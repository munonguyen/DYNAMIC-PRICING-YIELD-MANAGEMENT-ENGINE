package com.yieldengine.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/**
 * Externalized configuration properties for VNPAY Payment Gateway v2.1.0.
 */
@Getter
@Setter
@Configuration
@ConfigurationProperties(prefix = "vnpay")
public class VnPayProperties {

    private String payUrl;
    private String apiUrl;
    private String tmnCode;
    private String hashSecret;
    private String version = "2.1.0";
    private String commandPay = "pay";
    private String currCode = "VND";
    private String defaultOrderType = "other";
    private String defaultLocale = "vn";
    private String returnUrl;
    private String ipnUrl;
    private int expireMinutes = 15;
}

