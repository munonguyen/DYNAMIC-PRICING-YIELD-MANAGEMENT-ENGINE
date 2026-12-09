package com.yieldengine.health;

import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.AuthContext;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;

/**
 * Guards detailed Actuator endpoints (such as /actuator/health/dependencies and /actuator/info)
 * so only local loopback operators or authenticated platform ADMINs can read internal component details,
 * while keeping minimal liveness/readiness probe endpoints accessible to load balancers.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class ActuatorProbeSecurityFilter extends OncePerRequestFilter {

    private static final Set<String> PUBLIC_MINIMAL_PROBES = Set.of(
            "/actuator/health",
            "/actuator/health/liveness",
            "/actuator/health/readiness"
    );

    private static final Set<String> LOOPBACK_ADDRESSES = Set.of(
            "127.0.0.1",
            "::1",
            "0:0:0:0:0:0:0:1"
    );

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String path = normalizePath(request.getRequestURI());
        if (!path.startsWith("/actuator")) {
            filterChain.doFilter(request, response);
            return;
        }
        if (PUBLIC_MINIMAL_PROBES.contains(path)) {
            filterChain.doFilter(request, response);
            return;
        }
        if (isPlatformAdmin() || isDirectLoopback(request)) {
            filterChain.doFilter(request, response);
            return;
        }
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType("application/json");
        response.getWriter().write("{\"error\":\"FORBIDDEN\",\"message\":\"Actuator endpoint restricted to loopback or ADMIN\"}");
    }

    private static String normalizePath(String uri) {
        if (uri == null || uri.isEmpty()) return "";
        if (uri.length() > 1 && uri.endsWith("/")) {
            return uri.substring(0, uri.length() - 1);
        }
        return uri;
    }

    private static boolean isPlatformAdmin() {
        return AuthContext.current()
                .map(principal -> principal.hasPlatformRole("ADMIN"))
                .orElse(false);
    }

    private static boolean isDirectLoopback(HttpServletRequest request) {
        String forwardedFor = request.getHeader("X-Forwarded-For");
        if (forwardedFor != null && !forwardedFor.isBlank()) {
            String firstHop = forwardedFor.split(",")[0].trim();
            if (!LOOPBACK_ADDRESSES.contains(firstHop)) {
                return false;
            }
        }
        String remoteAddr = request.getRemoteAddr();
        return remoteAddr != null && LOOPBACK_ADDRESSES.contains(remoteAddr.trim());
    }
}
