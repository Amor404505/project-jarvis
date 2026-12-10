package com.jarvis.core.exception;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.net.ConnectException;
import java.net.UnknownHostException;
import java.net.http.HttpTimeoutException;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.Set;

/**
 * 下游 AI 异常文案与状态码脱敏解析器。
 */
public final class AiErrorMessageResolver {

    public static final String MSG_TIMEOUT = "AI 服务响应超时，请稍后重试";
    public static final String MSG_CONNECTION_FAILED = "AI 服务连接失败，请确认 AI 服务已启动后重试";
    public static final String MSG_GENERIC_FAILURE = "AI 服务调用失败，请稍后重试";

    private AiErrorMessageResolver() {
    }

    public static String resolveStreamError(Throwable ex) {
        return resolveMessage(ex);
    }

    public static String resolveMessage(Throwable ex) {
        if (ex == null) {
            return MSG_GENERIC_FAILURE;
        }

        boolean hasTimeout = false;
        boolean hasConnectFailure = false;
        String chineseReason = null;

        Set<Throwable> visited = Collections.newSetFromMap(new IdentityHashMap<>());
        Throwable current = ex;
        while (current != null && visited.add(current)) {
            if (current instanceof HttpTimeoutException) {
                hasTimeout = true;
            } else if (current instanceof ConnectException || current instanceof UnknownHostException) {
                hasConnectFailure = true;
            } else if (chineseReason == null && current instanceof ResponseStatusException rse) {
                String reason = rse.getReason();
                if (reason != null && !reason.isBlank() && containsChinese(reason)) {
                    chineseReason = reason.trim();
                }
            }
            current = current.getCause();
        }

        if (hasTimeout) {
            return MSG_TIMEOUT;
        }
        if (hasConnectFailure) {
            return MSG_CONNECTION_FAILED;
        }
        if (chineseReason != null) {
            return chineseReason;
        }
        return MSG_GENERIC_FAILURE;
    }

    public static HttpStatus resolveHttpStatus(Throwable ex) {
        if (ex == null) {
            return HttpStatus.BAD_GATEWAY;
        }

        Set<Throwable> visited = Collections.newSetFromMap(new IdentityHashMap<>());
        Throwable current = ex;
        while (current != null && visited.add(current)) {
            if (current instanceof HttpTimeoutException
                    || current instanceof ConnectException
                    || current instanceof UnknownHostException) {
                return HttpStatus.SERVICE_UNAVAILABLE;
            }
            current = current.getCause();
        }
        return HttpStatus.BAD_GATEWAY;
    }

    private static boolean containsChinese(String text) {
        return text.codePoints().anyMatch(cp -> Character.UnicodeScript.of(cp) == Character.UnicodeScript.HAN);
    }
}
