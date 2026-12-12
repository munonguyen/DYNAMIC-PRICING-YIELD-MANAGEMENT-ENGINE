package com.yieldengine.advisor;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@Component
public class InternalTokenFilter extends OncePerRequestFilter {
    private final AdvisorProperties properties;
    public InternalTokenFilter(AdvisorProperties properties) { this.properties = properties; }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        response.setHeader("Cache-Control", "no-store");
        if (!"/internal/advise".equals(request.getServletPath())) {
            fail(response, 404, "NOT_FOUND");
            return;
        }
        String token = properties.getInternalToken();
        if (token == null || token.isBlank()) {
            fail(response, 503, "ADVISOR_UNAVAILABLE");
            return;
        }
        String provided = request.getHeader("Authorization");
        if (provided == null || provided.length() > 1024
                || !MessageDigest.isEqual(("Bearer " + token).getBytes(StandardCharsets.UTF_8),
                        provided.getBytes(StandardCharsets.UTF_8))) {
            fail(response, 401, "UNAUTHORIZED");
            return;
        }
        if (request.getContentLengthLong() > 256 * 1024) {
            fail(response, 413, "REQUEST_TOO_LARGE");
            return;
        }
        chain.doFilter(request, response);
    }

    private static void fail(HttpServletResponse response, int status, String code) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.getWriter().write("{\"code\":\"" + code + "\"}");
    }
}
