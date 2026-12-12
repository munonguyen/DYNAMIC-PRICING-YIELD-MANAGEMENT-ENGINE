package com.yieldengine.advisor;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "advisor")
public class AdvisorProperties {
    private boolean enabled;
    private String apiKey = "";
    private String model = "";
    private String internalToken = "";
    private String openaiBaseUrl = "https://api.openai.com";

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public String getApiKey() { return apiKey; }
    public void setApiKey(String apiKey) { this.apiKey = apiKey; }
    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
    public String getInternalToken() { return internalToken; }
    public void setInternalToken(String internalToken) { this.internalToken = internalToken; }
    public String getOpenaiBaseUrl() { return openaiBaseUrl; }
    public void setOpenaiBaseUrl(String openaiBaseUrl) { this.openaiBaseUrl = openaiBaseUrl; }

    public boolean configured() {
        return enabled && hasText(apiKey) && hasText(model) && hasText(internalToken);
    }
    private static boolean hasText(String value) { return value != null && !value.isBlank(); }
}
