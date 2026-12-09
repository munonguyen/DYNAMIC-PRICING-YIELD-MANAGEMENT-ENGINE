package com.yieldengine.pagination;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import com.yieldengine.record.security.*;
import com.yieldengine.security.SessionStorePort;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class PaginationIntegrationTest {
    private static final UUID TENANT = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID OTHER = UUID.fromString("00000000-0000-0000-0000-000000000002");
    private static final UUID GROUP = UUID.fromString("a0000000-0000-0000-0000-000000000001");
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;
    @Autowired SessionStorePort sessions;
    UUID user;
    String prefix, admin, customer, manager;

    @BeforeEach
    void fixture() {
        user = UUID.randomUUID();
        prefix = "pagination_" + user.toString().substring(0, 8);
        jdbc.update(
                "INSERT INTO users(id,username,email,password_hash,first_name,last_name,status)"
                        + " VALUES(?,?,?,'fixture','Page','Owner','ACTIVE')",
                user,
                prefix,
                prefix + "@test.invalid");
        admin = token(user, "ADMIN", null);
        customer = token(user, "USER", null);
        manager = token(user, "MANAGER", TENANT);
    }

    @Test
    void directoryTraversesPastOneHundredWithTiedTimestampsAndGlobalFiltering() throws Exception {
        jdbc.update(
                """
                INSERT INTO users(id,username,email,password_hash,first_name,last_name,status,created_at)
                SELECT gen_random_uuid(),? || n,? || n || '@test.invalid','fixture','Fixture','Page',
                       CASE WHEN n%2=0 THEN 'ACTIVE' ELSE 'PENDING_VERIFICATION' END,'2026-01-01'::timestamptz
                FROM generate_series(1,113) n
                """,
                prefix + "_", prefix + "_");
        Set<String> ids = new HashSet<>();
        for (int page = 0; page < 6; page++) {
            var result =
                    page("/api/v1/admin/users/page?q=" + prefix + "_&size=20&page=" + page, admin);
            assertEquals(113, result.path("totalElements").asInt());
            assertEquals(6, result.path("totalPages").asInt());
            assertEquals(page < 5, result.path("hasNext").asBoolean());
            for (var row : result.path("items"))
                assertTrue(ids.add(row.path("id").asText()), "No duplicated tied rows");
        }
        assertEquals(113, ids.size());
        var filtered =
                page(
                        "/api/v1/admin/users/page?q=" + prefix + "_&status=ACTIVE&size=10&page=3",
                        admin);
        assertEquals(56, filtered.path("totalElements").asInt());
        for (var item : filtered.path("items"))
            assertEquals("ACTIVE", item.path("status").asText());
        var beyond = page("/api/v1/admin/users/page?q=" + prefix + "_&page=100", admin);
        assertTrue(beyond.path("items").isEmpty());
        assertEquals(113, beyond.path("totalElements").asInt());
    }

    @Test
    void literalSearchCannotTurnWildcardsOrInjectionIntoAllUsers() throws Exception {
        var wildcard = page("/api/v1/admin/users/page?q=%25", admin);
        assertEquals(0, wildcard.path("totalElements").asInt());
        var injection = page("/api/v1/admin/users/page?q=' OR 1=1 --", admin);
        assertEquals(0, injection.path("totalElements").asInt());
    }

    @Test
    void roleFilterUsesActiveAssignmentsWithoutDuplicatingUsers() throws Exception {
        jdbc.update(
                "INSERT INTO user_roles(id,user_id,role_id,role_scope) SELECT"
                        + " gen_random_uuid(),?,id,'PLATFORM' FROM roles WHERE code='ACCOUNTANT'",
                user);
        var result = page("/api/v1/admin/users/page?q=" + prefix + "&role=ACCOUNTANT", admin);
        assertEquals(1, result.path("totalElements").asInt());
        assertEquals(user.toString(), result.path("items").get(0).path("id").asText());
        assertEquals(
                0,
                page("/api/v1/admin/users/page?q=" + prefix + "&role=MODERATOR", admin)
                        .path("totalElements")
                        .asInt());
    }

    @Test
    void complaintsAndRefundsCountTheFilteredRelationAcrossSeveralPages() throws Exception {
        reservations(75);
        jdbc.update(
                """
                INSERT INTO customer_complaints(id,reservation_id,slot_start,tenant_id,opened_by,category,subject,description,requested_amount,status)
                SELECT gen_random_uuid(),id,slot_start,tenant_id,user_id,'OTHER',?,'Isolated pagination fixture',0,
                       CASE WHEN status='COMPLETED' THEN 'SUBMITTED' ELSE 'REJECTED' END
                FROM reservations WHERE user_id=?
                """,
                prefix,
                user);
        jdbc.update(
                """
                INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status)
                SELECT gen_random_uuid(),tenant_id,booking_id,'PLATFORM_REFUND','REFUND_'||id::text,'REFUND',1000,'PENDING'
                FROM reservations WHERE user_id=?
                """,
                user);
        var queue =
                page(
                        "/api/v1/finance/complaints/page?q="
                                + prefix
                                + "&status=SUBMITTED&page=1&size=20",
                        admin);
        assertEquals(37, queue.path("totalElements").asInt());
        assertEquals(17, queue.path("items").size());
        assertEquals(
                75,
                page("/api/v1/complaints/page?page=3&size=20", customer)
                        .path("totalElements")
                        .asInt());
        var refund =
                page("/api/v1/finance/refunds/page?tenantId=" + TENANT + "&page=3&size=20", admin);
        assertTrue(refund.path("totalElements").asInt() >= 75);
        String id = refund.path("items").get(0).path("obligationId").asText();
        // Search an exact reservation ID, independent of the current page.
        String reservation = refund.path("items").get(0).path("reservationId").asText();
        var searched = page("/api/v1/finance/refunds/page?q=" + reservation, admin);
        assertEquals(1, searched.path("totalElements").asInt());
        assertEquals(
                0,
                page("/api/v1/finance/complaints/page?q=not-present-" + prefix, admin)
                        .path("totalElements")
                        .asInt());
    }

    @Test
    void moderationQueuesAndPublicCatalogueExposeStablePages() throws Exception {
        jdbc.update(
                """
                INSERT INTO community_posts(id,author_id,author_name,author_role,post_type,sport_code,title,body,status,risk_score,created_at)
                SELECT gen_random_uuid(),?,'Fixture','USER','FIND_OPPONENT','FOOTBALL',?,'Pagination test','PENDING_MODERATION',0,'2026-01-01'::timestamptz
                FROM generate_series(1,65)
                """,
                user,
                prefix);
        String mod = token(user, "MODERATOR", null);
        var queue = page("/api/v1/moderation/posts/page?page=3&size=20", mod);
        assertTrue(queue.path("totalElements").asInt() >= 65);
        assertTrue(queue.path("items").size() > 0);
        page("/api/v1/moderation/comments/page", mod);
        page("/api/v1/moderation/reports/page", mod);
        mvc.perform(get("/api/v1/moderation/posts/page").header("Authorization", customer))
                .andExpect(status().isForbidden());
        var first = page("/api/v1/search/courts/page?size=1", customer);
        assertTrue(first.path("totalElements").asLong() > 1);
        assertEquals(1, first.path("items").size());
        var next = page("/api/v1/search/courts/page?size=1&page=1", customer);
        assertNotEquals(
                first.path("items").get(0).path("groupId"),
                next.path("items").get(0).path("groupId"));
        page("/api/v1/lessor/reviews/page?tenantId=" + TENANT, manager);
    }

    @Test
    void fullCataloguePagesHydrateOnlyVisibleRowsAndPreserveLiveListingFields() throws Exception {
        jdbc.update(
                """
                INSERT INTO resource_groups(id,tenant_id,sport_type_id,code,name,base_price,min_price,max_price,
                                            publish_status,status,checkin_mode)
                SELECT gen_random_uuid(),tenant_id,sport_type_id,?||n,?,base_price,min_price,max_price,
                       'PUBLISHED','ACTIVE','PIN_COUNTER'
                FROM resource_groups CROSS JOIN generate_series(1,113) n WHERE id=?
                """,
                prefix,
                prefix,
                GROUP);
        jdbc.update("UPDATE resource_groups SET deleted_at=now() WHERE code=?", prefix + "113");
        UUID quotedGroup =
                jdbc.queryForObject(
                        "SELECT id FROM resource_groups WHERE name=? AND deleted_at IS NULL ORDER"
                                + " BY id LIMIT 1",
                        UUID.class,
                        prefix);
        jdbc.update(
                """
                INSERT INTO time_slots(group_id,slot_start,slot_end,tenant_id,total_capacity,status)
                VALUES(?,'2026-01-01T03:00:00Z','2026-01-01T04:00:00Z',?,3,'OPEN')
                """,
                quotedGroup,
                TENANT);
        jdbc.update(
                """
                INSERT INTO slot_inventory(group_id,slot_start,tenant_id,held_count,total_capacity)
                VALUES(?,'2026-01-01T03:00:00Z',?,1,3)
                """,
                quotedGroup,
                TENANT);
        Set<String> ids = new HashSet<>();
        for (int index = 0; index < 6; index++) {
            var response =
                    mvc.perform(
                                    get("/api/v1/listings/page")
                                            .param("q", prefix)
                                            .param("from", "2026-01-01T00:00:00Z")
                                            .param("to", "2026-01-02T00:00:00Z")
                                            .param("page", String.valueOf(index))
                                            .param("size", "20"))
                            .andExpect(status().isOk())
                            .andReturn()
                            .getResponse();
            var result = json.readTree(response.getContentAsByteArray());
            assertEquals(112, result.path("totalElements").asInt());
            for (var item : result.path("items")) {
                assertTrue(ids.add(item.path("groupId").asText()));
                assertEquals("PIN_COUNTER", item.path("checkinMode").asText());
                assertTrue(item.path("upcomingSlots").isArray());
                assertTrue(item.path("slotSummary").isObject());
                assertTrue(item.has("avgRating"));
                assertTrue(item.path("playProfile").isObject());
                assertEquals(item.path("groupId"), item.path("playProfile").path("groupId"));
                if (quotedGroup.toString().equals(item.path("groupId").asText())) {
                    var quote = item.path("upcomingSlots").get(0);
                    assertNotNull(quote);
                    assertEquals(2, quote.path("availableCourts").asInt());
                    assertEquals(
                            item.path("basePrice").asLong(),
                            quote.path("currentDynamicPrice").asLong());
                    assertEquals(2, item.path("slotSummary").path("maxAvailableCourts").asInt());
                }
            }
        }
        assertEquals(112, ids.size());
        assertEquals(
                112,
                page("/api/v1/search/courts/page?q=" + prefix, customer)
                        .path("totalElements")
                        .asInt());
        var beyond = page("/api/v1/listings/page?q=" + prefix + "&page=99", customer);
        assertEquals(112, beyond.path("totalElements").asInt());
        assertTrue(beyond.path("items").isEmpty());
        mvc.perform(
                        get("/api/v1/listings/page")
                                .param("from", "2026-02-01T00:00:00Z")
                                .param("to", "2026-01-01T00:00:00Z"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void ticketsAndPaymentHistoryFilterBeforeLimitAndIsolateOwners() throws Exception {
        reservations(113);
        var page =
                page("/api/v1/bookings/my-tickets/page?status=COMPLETED&page=2&size=20", customer);
        assertEquals(56, page.path("totalElements").asInt());
        assertEquals(16, page.path("items").size());
        for (var row : page.path("items")) {
            assertEquals("COMPLETED", row.path("status").asText());
            assertTrue(row.path("qrToken").isNull());
        }
        var history = page("/api/v1/payments/history/page?page=5&size=20", customer);
        assertEquals(113, history.path("totalElements").asInt());
        assertEquals(13, history.path("items").size());
        assertEquals(
                0,
                page("/api/v1/bookings/my-tickets/page", token(UUID.randomUUID(), "USER", null))
                        .path("totalElements")
                        .asInt());
    }

    @Test
    void venueOrdersFilterGloballyAndRejectCrossTenantAccess() throws Exception {
        reservations(113);
        var page =
                page(
                        "/api/v1/checkins/orders/page?tenantId="
                                + TENANT
                                + "&q="
                                + prefix
                                + "&status=COMPLETED&page=2&size=20",
                        manager);
        assertEquals(56, page.path("totalElements").asInt());
        assertEquals(16, page.path("items").size());
        mvc.perform(
                        get("/api/v1/checkins/orders/page")
                                .param("tenantId", OTHER.toString())
                                .header("Authorization", manager))
                .andExpect(status().isForbidden());
        mvc.perform(
                        get("/api/v1/checkins/orders/page")
                                .header("Authorization", manager)
                                .param("from", "2026-02-02T00:00:00Z")
                                .param("to", "2026-01-01T00:00:00Z"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void remainingRoutesReturnCanonicalEmptyOrBoundedPagesAndKeepRbac() throws Exception {
        for (String path :
                List.of(
                        "/admin/tenants/page",
                        "/admin/resource-groups/page",
                        "/admin/ledger-entries/page",
                        "/admin/audit-logs/page",
                        "/internal/lessor-applications/page",
                        "/finance/refunds/page",
                        "/finance/complaints/page")) {
            var result = page("/api/v1" + path + "?size=1", admin);
            assertTrue(result.has("totalElements"), path);
            assertTrue(result.path("items").size() <= 1, path);
            mvc.perform(get("/api/v1" + path).header("Authorization", customer))
                    .andExpect(status().isForbidden());
        }
        assertEquals(
                0,
                page("/api/v1/checkins/history/page?tenantId=" + TENANT + "&method=UNUSED", manager)
                        .path("totalElements")
                        .asInt());
        assertEquals(0, page("/api/v1/complaints/page", customer).path("totalElements").asInt());
    }

    @Test
    void invalidPaginationIs400AndPrivateResponsesAreNotCached() throws Exception {
        for (String query :
                List.of("page=-1", "size=0", "size=101", "page=2147483647&size=100", "size=abc"))
            mvc.perform(get("/api/v1/admin/users/page?" + query).header("Authorization", admin))
                    .andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/admin/users/page").header("Authorization", admin))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"));
        mvc.perform(get("/api/v1/admin/users/page")).andExpect(status().isUnauthorized());
    }

    @Test
    void notificationPagesKeepTheGlobalUnreadSourceAndOwnerIsolation() throws Exception {
        jdbc.update(
                """
                INSERT INTO user_notifications(id,user_id,role_scope,category,title,body,is_read,created_at)
                SELECT gen_random_uuid(),?,'USER','BOOKING',?,'Fixture',n%2=0,'2026-01-01'::timestamptz FROM generate_series(1,65) n
                """,
                user, prefix);
        var filtered =
                page(
                        "/api/v1/account/notifications/page?unreadOnly=true&roleScope=USER&page=1&size=20",
                        customer);
        assertEquals(33, filtered.path("totalElements").asInt());
        assertEquals(13, filtered.path("items").size());
        var legacy = page("/api/v1/account/notifications?size=1", customer);
        assertEquals(33, legacy.path("unreadCount").asInt());
        assertEquals(
                0,
                page("/api/v1/account/notifications/page?roleScope=STAFF", customer)
                        .path("totalElements")
                        .asInt());
    }

    @Test
    void payosReviewPageUsesOpenOnlyAndLiteralGlobalSearch() throws Exception {
        jdbc.update(
                """
                INSERT INTO payos_webhook_events(id,channel_fingerprint,payload_digest,reference,order_code,amount,outcome,reason,received_at)
                SELECT gen_random_uuid(),'fixture',md5(?||n),?||n,n,1000,'REVIEW_REQUIRED','Fixture','2026-01-01'::timestamptz
                FROM generate_series(1,65) n
                """,
                prefix,
                prefix);
        var result =
                page("/api/v1/finance/payos/review/page?q=" + prefix + "&size=20&page=3", admin);
        assertEquals(65, result.path("totalElements").asInt());
        assertEquals(5, result.path("items").size());
        mvc.perform(get("/api/v1/finance/payos/review/page").header("Authorization", customer))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminLedgerAndAuditFiltersApplyBeforePagination() throws Exception {
        var result =
                page(
                        "/api/v1/admin/ledger-entries/page?accountCode=NOT_A_REAL_ACCOUNT&q="
                                + prefix,
                        admin);
        assertEquals(0, result.path("totalElements").asInt());
        var audit = page("/api/v1/admin/audit-logs/page?q=" + prefix, admin);
        assertEquals(0, audit.path("totalElements").asInt());
    }

    private void reservations(int count) {
        UUID unit =
                jdbc.queryForObject(
                        "SELECT id FROM units WHERE group_id=? LIMIT 1", UUID.class, GROUP);
        jdbc.update(
                """
                INSERT INTO bookings(id,tenant_id,user_id,contact_name,contact_phone,status)
                VALUES(?,?,?,?,'0901234567','CONFIRMED')
                """,
                user,
                TENANT,
                user,
                prefix);
        jdbc.update(
                """
                INSERT INTO reservations(id,slot_start,slot_end,tenant_id,group_id,unit_id,user_id,booking_id,status,locked_price,pricing_audit,created_at)
                SELECT gen_random_uuid(),'2026-01-01'::timestamptz + n*interval '1 hour',
                       '2026-01-01'::timestamptz + (n+1)*interval '1 hour',?,?,?,?,?,
                       CASE WHEN n%2=0 THEN 'COMPLETED' ELSE 'CANCELLED' END,200000,'{}'::jsonb,'2026-01-01'::timestamptz
                FROM generate_series(1,?) n
                """,
                TENANT, GROUP, unit, user, user, count);
    }

    private JsonNode page(String url, String token) throws Exception {
        return json.readTree(
                mvc.perform(get(url).header("Authorization", token))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsByteArray());
    }

    private String token(UUID id, String role, UUID tenant) {
        Instant now = Instant.now();
        return "Bearer "
                + sessions.createSession(
                        new SessionPrincipal(
                                id,
                                "fixture",
                                List.of(
                                        new RoleGrant(
                                                role,
                                                tenant == null ? "PLATFORM" : "TENANT",
                                                tenant)),
                                now,
                                now.plusSeconds(3600)),
                        Duration.ofHours(1));
    }
}
