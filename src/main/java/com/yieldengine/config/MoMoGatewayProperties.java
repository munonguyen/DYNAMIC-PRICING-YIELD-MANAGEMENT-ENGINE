package com.yieldengine.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/**
 * Externalized configuration properties for MoMo Vietnam PayGate v2.
 */
@Getter
@Setter
@Configuration
@ConfigurationProperties(prefix = "momo.gateway")
public class MoMoGatewayProperties {

    private String endpoint;
    private String sandboxHost;
    private String partnerCode;
    private String partnerName = "ArenaPulse";
    private String storeId = "ArenaPulseStore";
    private String accessKey;
    private String secretKey;
    private String redirectUrl;
    private String ipnUrl;
    private String lang = "vi";
    private String requestType = "captureWallet";
    private boolean liveHttpEnabled = true;
}

