package com.jarvis.core.websocket;

/**
 * 语音网关到 AI 上游服务的 WebSocket 连接抽象，便于生产 JDK 实现与测试桩替换。
 */
public interface UpstreamVoiceConnector {

    UpstreamSession connect(UpstreamListener listener);

    interface UpstreamSession {
        void sendText(String text);

        void sendBinary(byte[] data);

        void close();

        void abort();

        boolean isOpen();
    }

    interface UpstreamListener {
        void onTextMessage(String text);

        void onBinaryMessage(byte[] data);

        void onClosed(int statusCode, String reason);

        void onError(Throwable error);
    }
}
