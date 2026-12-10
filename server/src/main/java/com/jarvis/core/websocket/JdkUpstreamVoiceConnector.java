package com.jarvis.core.websocket;

import com.jarvis.core.config.JarvisProperties;
import com.jarvis.core.service.VoiceTicketService;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.concurrent.CompletionException;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 基于 JDK {@link HttpClient} 的上游语音 WebSocket 连接器实现。
 */
@Component
public class JdkUpstreamVoiceConnector implements UpstreamVoiceConnector {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(10);

    private final JarvisProperties props;
    private final Environment environment;
    private final HttpClient httpClient;

    public JdkUpstreamVoiceConnector(JarvisProperties props, Environment environment) {
        this.props = props;
        this.environment = environment;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(CONNECT_TIMEOUT)
                .build();
    }

    @Override
    public UpstreamSession connect(UpstreamListener listener) {
        if (listener == null) {
            throw new IllegalArgumentException("listener 不能为空");
        }
        String token = props != null ? props.aiInternalToken() : null;
        boolean testProfile = environment != null && environment.acceptsProfiles(Profiles.of("test"));
        if (!VoiceTicketService.isValidInternalToken(token, testProfile)) {
            throw new IllegalStateException("AI 服务内部鉴权令牌未配置或不符合安全要求");
        }

        URI upstreamUri = buildUpstreamWsUri(props.aiServiceUrl());
        AtomicBoolean open = new AtomicBoolean(true);
        FragmentReassemblerListener wsListener = new FragmentReassemblerListener(listener, open);

        WebSocket webSocket;
        try {
            webSocket = httpClient.newWebSocketBuilder()
                    .header("X-Internal-Token", token.trim())
                    .connectTimeout(CONNECT_TIMEOUT)
                    .buildAsync(upstreamUri, wsListener)
                    .join();
        } catch (CompletionException ex) {
            open.set(false);
            Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
            if (cause instanceof RuntimeException runtimeEx) {
                throw runtimeEx;
            }
            throw new IllegalStateException("连接 AI 语音服务失败: " + cause.getMessage(), cause);
        }

        return new JdkUpstreamSession(webSocket, open);
    }

    static URI buildUpstreamWsUri(String aiServiceUrl) {
        if (aiServiceUrl == null || aiServiceUrl.isBlank()) {
            throw new IllegalStateException("未配置 AI 服务地址");
        }
        String base = aiServiceUrl.trim().replaceAll("/+$", "");
        String wsBase;
        if (base.startsWith("https://")) {
            wsBase = "wss://" + base.substring("https://".length());
        } else if (base.startsWith("http://")) {
            wsBase = "ws://" + base.substring("http://".length());
        } else if (base.startsWith("ws://") || base.startsWith("wss://")) {
            wsBase = base;
        } else {
            wsBase = "ws://" + base;
        }
        return URI.create(wsBase + "/v1/voice/ws");
    }

    private static final class FragmentReassemblerListener implements WebSocket.Listener {

        private final UpstreamListener delegate;
        private final AtomicBoolean open;
        private final StringBuilder textBuffer = new StringBuilder();
        private final ByteArrayOutputStream binaryBuffer = new ByteArrayOutputStream();

        private FragmentReassemblerListener(UpstreamListener delegate, AtomicBoolean open) {
            this.delegate = delegate;
            this.open = open;
        }

        @Override
        public void onOpen(WebSocket webSocket) {
            webSocket.request(1);
        }

        @Override
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            textBuffer.append(data);
            if (last) {
                String complete = textBuffer.toString();
                textBuffer.setLength(0);
                delegate.onTextMessage(complete);
            }
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onBinary(WebSocket webSocket, ByteBuffer data, boolean last) {
            byte[] chunk = new byte[data.remaining()];
            data.get(chunk);
            binaryBuffer.writeBytes(chunk);
            if (last) {
                byte[] complete = binaryBuffer.toByteArray();
                binaryBuffer.reset();
                delegate.onBinaryMessage(complete);
            }
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            open.set(false);
            delegate.onClosed(statusCode, reason);
            return null;
        }

        @Override
        public void onError(WebSocket webSocket, Throwable error) {
            open.set(false);
            delegate.onError(error);
        }
    }

    private static final class JdkUpstreamSession implements UpstreamSession {

        private final WebSocket webSocket;
        private final AtomicBoolean open;
        private final Object sendLock = new Object();

        private JdkUpstreamSession(WebSocket webSocket, AtomicBoolean open) {
            this.webSocket = webSocket;
            this.open = open;
        }

        @Override
        public void sendText(String text) {
            if (!isOpen()) {
                throw new IllegalStateException("上游语音连接已关闭");
            }
            synchronized (sendLock) {
                try {
                    webSocket.sendText(text, true).join();
                } catch (CompletionException ex) {
                    open.set(false);
                    Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
                    throw new IllegalStateException("发送文本帧到上游失败: " + cause.getMessage(), cause);
                }
            }
        }

        @Override
        public void sendBinary(byte[] data) {
            if (!isOpen()) {
                throw new IllegalStateException("上游语音连接已关闭");
            }
            synchronized (sendLock) {
                try {
                    webSocket.sendBinary(ByteBuffer.wrap(data), true).join();
                } catch (CompletionException ex) {
                    open.set(false);
                    Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
                    throw new IllegalStateException("发送音频帧到上游失败: " + cause.getMessage(), cause);
                }
            }
        }

        @Override
        public void close() {
            if (open.compareAndSet(true, false)) {
                try {
                    webSocket.sendClose(WebSocket.NORMAL_CLOSURE, "client_closed")
                            .exceptionally(ex -> {
                                webSocket.abort();
                                return null;
                            });
                } catch (Exception ex) {
                    webSocket.abort();
                }
            }
        }

        @Override
        public void abort() {
            open.set(false);
            webSocket.abort();
        }

        @Override
        public boolean isOpen() {
            return open.get() && !webSocket.isOutputClosed() && !webSocket.isInputClosed();
        }
    }
}
