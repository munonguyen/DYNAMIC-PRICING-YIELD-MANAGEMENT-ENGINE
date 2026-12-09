package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.SessionStorePort;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@DisplayName("Lessor Bank Setting KYC, Personal CCCD KYC & MODERATOR Approval Integration Tests")
class BankAndIdentityKycIntegrationTest {

    private static final UUID TENANT_1 = UUID.fromString("00000000-0000-0000-0000-000000000001");

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired SessionStorePort sessions;

    @Test
    void lessorSubmitsBankSettingAndModeratorVerifiesBeforeActivatingOnWalletAndTransfers() throws Exception {
        // Ensure clean state inside rollback transaction
        jdbc.update("DELETE FROM tenant_bank_kyc_requests WHERE tenant_id = ?", TENANT_1);
        jdbc.update("UPDATE tenants SET bank_verified = false, direct_transfer_enabled = false WHERE id = ?", TENANT_1);

        UUID mgrId = createTempUser("lessor_bank_mgr");
        UUID modId = createTempUser("kyc_mod_officer");
        UUID playerId = createTempUser("player_cccd_user");

        String mgrToken = bearer(mgrId, "lessor_mgr", "MANAGER", "TENANT", TENANT_1);
        String modToken = bearer(modId, "mod_kyc", "MODERATOR", "PLATFORM", null);
        String userToken = bearer(playerId, "player_cccd", "USER", "PLATFORM", null);

        // 1. Lessor cannot enable direct transfer while bankVerified == false
        mvc.perform(patch("/api/v1/tenants/" + TENANT_1 + "/direct-transfer")
                        .header("Authorization", mgrToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":true}"))
                .andExpect(status().isConflict());

        // 2. Lessor submits new receiving bank setting from Escrow Wallet
        byte[] reqBytes = mvc.perform(post("/api/v1/tenants/" + TENANT_1 + "/bank-kyc-request")
                        .header("Authorization", mgrToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "bankCode": "TCB",
                                  "bankName": "Techcombank",
                                  "bankAccountNumber": "19036888999012",
                                  "bankAccountHolder": "TRAN MINH DUC",
                                  "branchName": "Sở Giao Dịch",
                                  "representativeCccd": "001092004567",
                                  "representativeName": "TRẦN MINH ĐỨC",
                                  "taxCode": "0100109106",
                                  "proofNote": "Xác thực tài khoản TCB nhận chuyển khoản user"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING_KYC_VERIFY"))
                .andExpect(jsonPath("$.holderMatchScore", greaterThanOrEqualTo(60)))
                .andReturn().getResponse().getContentAsByteArray();

        String bankReqId = json.readTree(reqBytes).path("id").asText();
        org.junit.jupiter.api.Assertions.assertEquals(7, UUID.fromString(bankReqId).version());

        // 3. Regular USER cannot access MODERATOR KYC overview
        mvc.perform(get("/api/v1/moderation/kyc-overview").header("Authorization", userToken))
                .andExpect(status().isForbidden());

        // 4. MODERATOR sees pending bank KYC and approves it
        mvc.perform(get("/api/v1/moderation/kyc-overview").header("Authorization", modToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bankKycRequests[?(@.id=='" + bankReqId + "')]").isNotEmpty());

        mvc.perform(post("/api/v1/moderation/bank-kyc/" + bankReqId + "/decision")
                        .header("Authorization", modToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"APPROVE\",\"note\":\"Đã đối chiếu CCCD và pháp nhân\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        // 5. Wallet reflects KYC-verified payout bank, stays strictly in Platform Escrow mode, and allows gateway selection
        mvc.perform(get("/api/v1/tenants/" + TENANT_1 + "/escrow-wallet").header("Authorization", mgrToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bankCode").value("TCB"))
                .andExpect(jsonPath("$.bankAccountNumberRaw").value("19036888999012"))
                .andExpect(jsonPath("$.bankVerified").value(true))
                .andExpect(jsonPath("$.directTransferEnabled").value(false))
                .andExpect(jsonPath("$.acceptedPaymentProviders", contains("PAYOS")));

        // Legacy direct-transfer toggle cannot bypass Platform Escrow even after KYC approval
        mvc.perform(patch("/api/v1/tenants/" + TENANT_1 + "/direct-transfer")
                        .header("Authorization", mgrToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":true}"))
                .andExpect(status().isConflict());

        // 6. User submits Personal CCCD KYC and MODERATOR verifies it
        byte[] idBytes = mvc.perform(post("/api/v1/users/me/identity-kyc")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Nguyễn Minh Quân",
                                  "cccdNumber": "001096012345",
                                  "dateOfBirth": "1996-05-14",
                                  "gender": "MALE",
                                  "permanentAddress": "Hai Bà Trưng, Hà Nội"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING_KYC_VERIFY"))
                .andReturn().getResponse().getContentAsByteArray();

        String subId = json.readTree(idBytes).path("id").asText();
        org.junit.jupiter.api.Assertions.assertEquals(7, UUID.fromString(subId).version());

        mvc.perform(post("/api/v1/moderation/identity-kyc/" + subId + "/decision")
                        .header("Authorization", modToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"VERIFIED\",\"note\":\"CCCD hợp lệ\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("VERIFIED"));

        // 7. MODERATOR can also inspect Partner Lessor KYC queue
        mvc.perform(get("/api/v1/internal/lessor-applications").header("Authorization", modToken))
                .andExpect(status().isOk());
    }

    private UUID createTempUser(String prefix) {
        UUID id = UUID.randomUUID();
        String suffix = id.toString().substring(0, 8);
        jdbc.update("""
                INSERT INTO users (id, username, email, password_hash, first_name, last_name, status)
                VALUES (?, ?, ?, 'test-hash', 'Test', 'User', 'ACTIVE')
                """, id, prefix + "_" + suffix, prefix + "_" + suffix + "@test.local");
        return id;
    }

    private String bearer(UUID userId, String username, String role, String scope, UUID tenantId) {
        Instant now = Instant.now();
        String token = sessions.createSession(new SessionPrincipal(
                userId,
                username,
                List.of(new RoleGrant(role, scope, tenantId)),
                now,
                now.plusSeconds(3600)
        ), Duration.ofHours(1));
        return "Bearer " + token;
    }
}

