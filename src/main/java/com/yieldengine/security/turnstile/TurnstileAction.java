package com.yieldengine.security.turnstile;

public enum TurnstileAction {
    LOGIN("login"), REGISTER("register");

    private final String value;
    TurnstileAction(String value) { this.value = value; }
    public String value() { return value; }
    public String nativeAction() { return value + "_native"; }

    public static TurnstileAction fromValue(String value) {
        if (value == null || "login".equals(value)) return LOGIN;
        if ("register".equals(value)) return REGISTER;
        throw TurnstileErrors.invalid();
    }
}
