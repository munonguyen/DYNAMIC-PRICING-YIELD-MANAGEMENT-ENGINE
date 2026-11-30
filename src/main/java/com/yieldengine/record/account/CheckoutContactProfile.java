package com.yieldengine.record.account;

public record CheckoutContactProfile(String fullName, String phone, String email,
                                     boolean phoneVerified, boolean emailVerified,
                                     boolean phoneOtpAvailable, boolean emailOtpAvailable) { }
