package com.yieldengine.fixtures;

import org.springframework.jdbc.core.JdbcTemplate;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

/** Pre-verified account fixture for payment tests; real OTP behavior has its own HTTP/DB suite. */
public final class VerifiedContactFixtures {
    private VerifiedContactFixtures() { }
    public static void activateAccount(JdbcTemplate jdbc, UUID user) {
        profileEmail(jdbc, user);
        jdbc.update("UPDATE users SET status='ACTIVE',email_verification_source='EMAIL_OTP' WHERE id=?", user);
    }
    public static void profilePhone(JdbcTemplate jdbc, UUID user) {
        Timestamp at = Timestamp.from(Instant.now().truncatedTo(ChronoUnit.MICROS));
        jdbc.update("UPDATE users SET phone='+84912345678',phone_verified_at=? WHERE id=?", at, user);
        jdbc.update("""
                INSERT INTO account_verification_challenges
                    (id,user_id,channel,target_value,otp_sha256,attempts,expires_at,verified_at,purpose,externally_delivered)
                VALUES (?,?,'PHONE','+84912345678','completed-test-fixture-not-a-usable-otp',1,?,?,'PROFILE',true)
                """, UUID.randomUUID(), user, at, at);
    }
    public static void profileEmail(JdbcTemplate jdbc, UUID user) {
        Timestamp at = Timestamp.from(Instant.now().truncatedTo(ChronoUnit.MICROS));
        String email = jdbc.queryForObject("SELECT lower(email) FROM users WHERE id=?", String.class, user);
        jdbc.update("UPDATE users SET email_verified_at=? WHERE id=?", at, user);
        jdbc.update("""
                INSERT INTO account_verification_challenges
                    (id,user_id,channel,target_value,otp_sha256,attempts,expires_at,verified_at,purpose,externally_delivered)
                VALUES (?,?,'EMAIL',?,'completed-test-fixture-not-a-usable-otp',1,?,?,'PROFILE',true)
                """, UUID.randomUUID(), user, email, at, at);
    }
    public static void bookingContact(JdbcTemplate jdbc, UUID booking) {
        jdbc.update("UPDATE bookings SET contact_name='Test Customer',contact_phone='+84912345678',contact_email='fixture@example.test' WHERE id=?", booking);
    }
}
