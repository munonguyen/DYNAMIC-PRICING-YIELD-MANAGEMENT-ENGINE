package com.yieldengine.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.dto.request.HoldSlotRequest;
import com.yieldengine.dto.response.PriceQuoteResponse;
import com.yieldengine.entity.Reservation;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.record.vnpay.CreateVnPayPaymentRequest;
import com.yieldengine.record.vnpay.VnPayPaymentUrlResponse;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.BookingOrchestratorService;
import com.yieldengine.service.CheckInService;
import com.yieldengine.service.CheckoutPaymentService;
import com.yieldengine.service.PricingEngineService;
import com.yieldengine.service.VnPayPaymentService;
import com.yieldengine.service.vnpay.VnPayCryptoCodec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = {
        "vnpay.tmn-code=ARENA_TEST",
        "vnpay.hash-secret=arena-test-vnpay-fixture-key",
        "vnpay.pay-url=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html"
})
@DisplayName("Escrow-only Payment Policy, Lessor Provider Settings & Multi-Gateway Balance Tests")
class EscrowPaymentRulesAndMultiGatewayBalanceTest {

    private static final UUID TENANT_1 = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID GROUP_1 = UUID.fromString("a0000000-0000-0000-0000-000000000001");

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired SessionStorePort sessions;
    @Autowired PricingEngineService pricingEngine;
    @Autowired BookingOrchestratorService orchestrator;
    @Autowired CheckoutPaymentService checkoutPaymentService;
    @Autowired VnPayPaymentService vnPayPaymentService;
    @Autowired VnPayCryptoCodec vnPayCodec;
    @Autowired CheckInService checkInService;
    @Autowired ReservationRepository reservationRepository;

    @AfterEach
    void clearAuth() {
        AuthContext.clear();
    }

    @Test
    @DisplayName("Lessor payment providers filter checkout list and FULL_PREPAY rejects partial deposit")
    void venuePaymentProvidersAndFullPrepayPolicyAreEnforced() throws Exception {
        UUID mgrId = createUser("escrow_mgr");
        UUID playerId = createUser("escrow_player");
        String mgrToken = bearer(mgrId, "escrow_mgr", "MANAGER", "TENANT", TENANT_1);
        String playerToken = bearer(playerId, "escrow_player", "USER", "PLATFORM", null);

        // Manager enables only VNPAY_ESCROW on this venue
        mvc.perform(patch("/api/v1/tenants/" + TENANT_1 + "/settings")
                        .header("Authorization", mgrToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"acceptedPaymentProviders\":[\"VNPAY_ESCROW\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.acceptedPaymentProviders", containsInAnyOrder("VNPAY_ESCROW")));

        mvc.perform(get("/api/v1/payments/providers?tenantId=" + TENANT_1)
                        .header("Authorization", playerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasItem("VNPAY_ESCROW")))
                .andExpect(jsonPath("$", not(hasItem("MOMO_WALLET"))));

        // Manager sets court group to FULL_PREPAY
        mvc.perform(patch("/api/v1/inventory/groups/" + GROUP_1 + "/settings")
                        .header("Authorization", mgrToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"balancePaymentMode\":\"FULL_PREPAY\"}"))
                .andExpect(status().isNoContent());

        HoldSlotRequest hold = createFutureHold(playerId);
        var held = orchestrator.holdSlot(hold, "idem-full-" + UUID.randomUUID());

        // Partial deposit via VNPAY must be rejected when FULL_PREPAY is active
        assertTrue(held.getDepositAmount() < held.getLockedPrice());
        mvc.perform(post("/api/v1/payments/vnpay/create-payment")
                        .header("Authorization", playerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "reservationId", held.getReservationId(),
                                "amount", held.getDepositAmount(), "customerName", "Test Customer", "customerPhone", "0912345678", "customerEmail", verifiedEmail(playerId)
                        ))))
                .andExpect(status().isBadRequest());

        // 100% full prepay succeeds and exposes inline QR paymentUrl on status
        mvc.perform(post("/api/v1/payments/vnpay/create-payment")
                        .header("Authorization", playerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "reservationId", held.getReservationId(),
                                "amount", held.getLockedPrice(), "customerName", "Test Customer", "customerPhone", "0912345678", "customerEmail", verifiedEmail(playerId)
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.paymentUrl").isNotEmpty());

        mvc.perform(get("/api/v1/bookings/" + held.getReservationId() + "/payment-status")
                        .header("Authorization", playerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentStatus").value("PENDING"))
                .andExpect(jsonPath("$.paymentUrl").isNotEmpty())
                .andExpect(jsonPath("$.paymentQr.payload").isNotEmpty());
    }

    @Test
    @DisplayName("ONLINE_REQUIRED blocks check-in until remaining balance is settled via VNPAY")
    void onlineRequiredBlocksCheckInUntilVnPayBalanceSettled() throws Exception {
        UUID mgrId = createUser("online_req_mgr");
        UUID playerId = createUser("online_req_player");
        String mgrToken = bearer(mgrId, "online_req_mgr", "MANAGER", "TENANT", TENANT_1);
        String playerToken = bearer(playerId, "online_req_player", "USER", "PLATFORM", null);

        mvc.perform(patch("/api/v1/inventory/groups/" + GROUP_1 + "/settings")
                        .header("Authorization", mgrToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"balancePaymentMode\":\"ONLINE_REQUIRED\"}"))
                .andExpect(status().isNoContent());

        HoldSlotRequest hold = createFutureHold(playerId);
        var held = orchestrator.holdSlot(hold, "idem-online-" + UUID.randomUUID());

        VnPayPaymentUrlResponse depositSession = vnPayPaymentService.createPaymentUrl(
                new CreateVnPayPaymentRequest(held.getReservationId(), held.getDepositAmount(), null, "vn", null,
                        null, "Test Customer", "0912345678", verifiedEmail(playerId), false, null, null, null),
                "127.0.0.1",
                playerId
        );
        vnPayPaymentService.handleIpnCallback(signedVnPayIpn(depositSession.txnRef(), depositSession.vnpAmount()));

        // Check-in must be blocked before remaining balance is paid online
        AuthContext.set(new SessionPrincipal(mgrId, "online_req_mgr",
                List.of(new RoleGrant("MANAGER", "TENANT", TENANT_1)), Instant.now(), Instant.now().plusSeconds(3600)), mgrToken);
        assertThrows(com.yieldengine.exception.BusinessConflictException.class,
                () -> checkInService.manualCheckIn(held.getReservationId()));

        // Settle remaining balance using VNPAY balance endpoint + IPN
        byte[] balanceJson = mvc.perform(post("/api/v1/payments/balance/" + held.getReservationId() + "/vnpay")
                        .header("Authorization", playerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentUrl").isNotEmpty())
                .andReturn().getResponse().getContentAsByteArray();

        String balanceTxnRef = json.readTree(balanceJson).path("txnRef").asText();
        long balanceVnpAmount = json.readTree(balanceJson).path("vnpAmount").asLong();
        assertEquals("00", vnPayPaymentService.handleIpnCallback(signedVnPayIpn(balanceTxnRef, balanceVnpAmount)).rspCode());

        var afterBalance = checkoutPaymentService.getStatus(held.getReservationId(), playerId);
        assertEquals(0L, afterBalance.remainingAtVenue());
        assertEquals(held.getLockedPrice(), afterBalance.paidAmount());

        // Now manual check-in succeeds cleanly!
        AuthContext.set(new SessionPrincipal(mgrId, "online_req_mgr",
                List.of(new RoleGrant("MANAGER", "TENANT", TENANT_1)), Instant.now(), Instant.now().plusSeconds(3600)), mgrToken);
        var checkedIn = checkInService.manualCheckIn(held.getReservationId());
        assertEquals("COMPLETED", checkedIn.reservationStatus());
    }

    private HoldSlotRequest createFutureHold(UUID playerId) {
        Instant slotStart = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.HOURS);
        jdbc.update("""
                INSERT INTO time_slots (group_id, slot_start, tenant_id, slot_end, total_capacity, status)
                VALUES (?, ?, ?, ?, 4, 'OPEN')
                ON CONFLICT (group_id, slot_start) DO NOTHING
                """, GROUP_1, java.sql.Timestamp.from(slotStart), TENANT_1, java.sql.Timestamp.from(slotStart.plusSeconds(3600)));
        jdbc.update("""
                INSERT INTO slot_inventory (group_id, slot_start, tenant_id, held_count, confirmed_count, total_capacity)
                VALUES (?, ?, ?, 0, 0, 4)
                ON CONFLICT (group_id, slot_start) DO NOTHING
                """, GROUP_1, java.sql.Timestamp.from(slotStart), TENANT_1);

        PriceQuoteResponse quote = pricingEngine.getPriceQuote(GROUP_1, slotStart, playerId.toString());
        return HoldSlotRequest.builder()
                .groupId(GROUP_1)
                .slotStart(slotStart)
                .userId(playerId.toString())
                .priceLockToken(quote.getPriceLockToken())
                .build();
    }

    private Map<String, String> signedVnPayIpn(String txnRef, long vnpAmount) {
        Map<String, String> params = new LinkedHashMap<>();
        params.put("vnp_Amount", String.valueOf(vnpAmount));
        params.put("vnp_BankCode", "VNPAYQR");
        params.put("vnp_BankTranNo", "VNP" + System.nanoTime());
        params.put("vnp_CardType", "QRCODE");
        params.put("vnp_OrderInfo", "ArenaPulse Escrow Test");
        params.put("vnp_PayDate", "20261130093000");
        params.put("vnp_ResponseCode", "00");
        params.put("vnp_TmnCode", "ARENA_TEST");
        params.put("vnp_TransactionNo", "14988899");
        params.put("vnp_TransactionStatus", "00");
        params.put("vnp_TxnRef", txnRef);
        String signed = vnPayCodec.buildSignedPaymentUrl("https://example.test", params, "arena-test-vnpay-fixture-key");
        String query = signed.substring(signed.indexOf('?') + 1);
        Map<String, String> result = new LinkedHashMap<>();
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            result.put(java.net.URLDecoder.decode(pair.substring(0, idx), java.nio.charset.StandardCharsets.UTF_8),
                    java.net.URLDecoder.decode(pair.substring(idx + 1), java.nio.charset.StandardCharsets.UTF_8));
        }
        return result;
    }

    private String verifiedEmail(UUID userId) {
        return jdbc.queryForObject("SELECT email FROM users WHERE id=?", String.class, userId);
    }

    private UUID createUser(String prefix) {
        UUID id = UUID.randomUUID();
        String suffix = id.toString().substring(0, 8);
        jdbc.update("""
                INSERT INTO users (id, username, email, password_hash, first_name, last_name, status)
                VALUES (?, ?, ?, 'test-hash', 'Test', 'User', 'ACTIVE')
                """, id, prefix + "_" + suffix, prefix + "_" + suffix + "@test.local");
        com.yieldengine.fixtures.VerifiedContactFixtures.profileEmail(jdbc, id);
        return id;
    }

    private String bearer(UUID userId, String username, String role, String scope, UUID tenantId) {
        Instant now = Instant.now();
        String token = sessions.createSession(new SessionPrincipal(
                userId, username, List.of(new RoleGrant(role, scope, tenantId)), now, now.plusSeconds(3600)
        ), Duration.ofHours(1));
        return "Bearer " + token;
    }
}
