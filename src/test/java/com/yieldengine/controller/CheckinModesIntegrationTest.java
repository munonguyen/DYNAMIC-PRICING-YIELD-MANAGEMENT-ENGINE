package com.yieldengine.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.record.security.*;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.security.*;
import com.yieldengine.service.*;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest @AutoConfigureMockMvc @Transactional
class CheckinModesIntegrationTest {
    @Autowired JdbcTemplate db; @Autowired MockMvc mvc; @Autowired ObjectMapper json;
    @Autowired TicketPassService passes; @Autowired CustomerTicketReadService tickets;
    @Autowired CheckInService checkin; @Autowired ReservationRepository reservations;
    @Autowired PriceLockTokenService tokens; @Autowired EntityManager em;
    @Autowired com.yieldengine.repository.OutboxEventRepository outbox;
    @Autowired com.yieldengine.service.worker.OutboxRelayScheduler relay;
    @MockBean SessionStorePort sessions;
    UUID tenant,user,group,unit,reservation,booking,jti;Instant start;
    SessionPrincipal staff;
    @BeforeEach void seed() {
        tenant=UUID.randomUUID();user=UUID.randomUUID();group=UUID.randomUUID();unit=UUID.randomUUID();
        reservation=UUID.randomUUID();booking=UUID.randomUUID();jti=UUID.randomUUID();start=Instant.now();
        db.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture','Mode','Reviewer','ACTIVE')",user,"mode_"+user,user+"@example.test");
        db.update("INSERT INTO tenants(id,code,name,checkin_mode) VALUES(?,?,'Mode fixture','QR_AND_PIN')",tenant,"MODE_"+tenant);
        db.update("INSERT INTO resource_groups(id,tenant_id,code,name,base_price,min_price,max_price,sport_type_id,slot_minutes,checkin_mode,publish_status) VALUES(?,?,'MODE','Mode court',300000,300000,300000,1,60,'QR_AND_PIN','PUBLISHED')",group,tenant);
        db.update("INSERT INTO units(id,tenant_id,group_id,unit_number) VALUES(?,?,?,'MODE01')",unit,tenant,group);
        db.update("INSERT INTO bookings(id,tenant_id,user_id,total_amount,deposit_total,status) VALUES(?,?,?,300000,90000,'CONFIRMED')",booking,tenant,user);
        db.update("INSERT INTO reservations(id,slot_start,slot_end,duration_slots,tenant_id,booking_id,group_id,unit_id,user_id,status,locked_price,deposit_amount,pricing_audit,policy_snapshot,hold_expires_at,qr_jti) VALUES(?,?,?,1,?,?,?,?,?,'CONFIRMED',300000,90000,'{}'::jsonb,'{\"rentalCommissionPct\":10,\"forfeitCommissionPct\":10}'::jsonb,now()+interval '1 hour',?)",
                reservation,Timestamp.from(start),Timestamp.from(start.plusSeconds(3600)),tenant,booking,group,unit,user,jti);
        db.update("INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status,gateway_verified_at) VALUES(gen_random_uuid(),?,?,'PAYOS',?,'FULL_SETTLEMENT',300000,'SUCCESS',now())",tenant,booking,"MODE_"+reservation);
        staff=actor(tenant);AuthContext.set(staff,"fixture");when(sessions.findSession(anyString())).thenReturn(Optional.of(staff));
    }
    SessionPrincipal actor(UUID venue) { return new SessionPrincipal(user,"fixture",List.of(new RoleGrant("MANAGER","TENANT",venue)),Instant.now(),Instant.now().plusSeconds(3600)); }
    @AfterEach void clear() { AuthContext.clear(); }
    void mode(String mode) { db.update("UPDATE resource_groups SET checkin_mode=? WHERE id=?",mode,group);em.clear(); }
    com.yieldengine.record.ops.TicketPassSnapshot pass() { return passes.buildPassSnapshot(reservations.findByReservationId(reservation).orElseThrow()); }
    String pin() { return tokens.deriveCheckInPin(reservation,jti); }

    @ParameterizedTest @ValueSource(strings={"QR_STAFF","PIN_COUNTER","MANUAL","QR_AND_PIN"})
    void snapshotAndCustomerReadExposeOnlyPermittedCredentials(String mode) {
        mode(mode);var pass=pass();var ticket=tickets.listTickets(user,reservation,0,10).get(0);
        boolean qr=mode.equals("QR_STAFF")||mode.equals("QR_AND_PIN");boolean pin=!mode.equals("QR_STAFF");
        assertEquals(qr,pass.qrToken()!=null);assertEquals(pin,pass.checkinPinCode()!=null);
        assertEquals(qr,ticket.qrToken()!=null);assertEquals(pin,ticket.checkinPinCode()!=null);
        assertTrue(tickets.listTickets(UUID.randomUUID(),reservation,0,10).isEmpty());
    }
    @Test void dualQrConsumesTheWholePassAndCannotReplayViaPin() {
        var pass=pass();assertEquals("QR_SCAN",checkin.scanQrCheckIn(pass.qrToken(),null,0L).method());
        assertThrows(BusinessConflictException.class,()->checkin.verifyPinCheckIn(reservation,pin(),null,0L));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM check_ins WHERE reservation_id=?",Integer.class,reservation));
        assertNotNull(db.queryForObject("SELECT pin_consumed_at FROM reservations WHERE id=?",Timestamp.class,reservation));
        em.flush();
        assertFalse(db.queryForObject("SELECT title FROM user_notifications WHERE reservation_id=? ORDER BY created_at DESC LIMIT 1",String.class,reservation).startsWith("notif."));
        assertFalse(db.queryForObject("SELECT title_en FROM user_notifications WHERE reservation_id=? ORDER BY created_at DESC LIMIT 1",String.class,reservation).startsWith("notif."));
        var used=tickets.listTickets(user,reservation,0,10).get(0);assertNull(used.qrToken());assertNull(used.checkinPinCode());
    }
    @Test void dualPinConsumesTheWholePassAndCannotReplayViaQr() {
        var pass=pass();assertEquals("PIN_COUNTER",checkin.verifyPinCheckIn(reservation,pass.checkinPinCode(),null,0L).method());
        assertThrows(BusinessConflictException.class,()->checkin.scanQrCheckIn(pass.qrToken(),null,0L));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM check_ins WHERE reservation_id=?",Integer.class,reservation));
    }
    @Test void oldQrIsRejectedAfterSwitchToCounterModeAndQrOnlyRejectsPin() {
        String old=pass().qrToken();mode("PIN_COUNTER");
        assertThrows(BusinessConflictException.class,()->checkin.scanQrCheckIn(old,null,0L));
        assertFalse(checkin.inspectQrTicket(old).valid());
        mode("QR_STAFF");assertThrows(BusinessConflictException.class,()->checkin.verifyPinCheckIn(reservation,pin(),null,0L));
        assertEquals(0,db.queryForObject("SELECT count(*) FROM check_ins WHERE reservation_id=?",Integer.class,reservation));
    }
    @Test void dualStillEnforcesTenantAndCounterReceiptBeforeConsumption() {
        var pass=pass();AuthContext.set(actor(UUID.randomUUID()),"fixture");
        assertThrows(ForbiddenAccessException.class,()->checkin.scanQrCheckIn(pass.qrToken(),null,0L));
        assertThrows(ForbiddenAccessException.class,()->checkin.verifyPinCheckIn(reservation,pin(),null,0L));
        AuthContext.set(staff,"fixture");db.update("UPDATE payments SET amount=90000 WHERE booking_id=?",booking);em.clear();
        assertThrows(BusinessConflictException.class,()->checkin.verifyPinCheckIn(reservation,pin(),null,1L));
        assertEquals("CONFIRMED",db.queryForObject("SELECT status FROM reservations WHERE id=?",String.class,reservation));
        assertEquals("PIN_COUNTER",checkin.verifyPinCheckIn(reservation,pin(),null,210000L).method());
        assertEquals(210000,db.queryForObject("SELECT amount FROM counter_rental_receipts WHERE reservation_id=?",Long.class,reservation));
    }
    @Test void pendingUnpaidAndCancelledBookingsDoNotExposeCredentials() {
        db.update("UPDATE reservations SET status='HELD' WHERE id=?",reservation);em.clear();
        var held=tickets.listTickets(user,reservation,0,10).get(0);assertNull(held.qrToken());assertNull(held.checkinPinCode());
        db.update("UPDATE reservations SET status='CONFIRMED' WHERE id=?",reservation);db.update("UPDATE payments SET gateway_verified_at=NULL WHERE booking_id=?",booking);
        em.clear();var unpaid=tickets.listTickets(user,reservation,0,10).get(0);assertNull(unpaid.qrToken());assertNull(unpaid.checkinPinCode());
        db.update("UPDATE reservations SET status='CANCELLED' WHERE id=?",reservation);em.clear();
        var cancelled=tickets.listTickets(user,reservation,0,10).get(0);assertNull(cancelled.qrToken());assertNull(cancelled.checkinPinCode());
    }
    @Test void absentCredentialNonceDoesNotCreateAnUnverifiablePass() {
        db.update("UPDATE reservations SET qr_jti=NULL WHERE id=?",reservation);em.clear();
        assertThrows(BusinessConflictException.class,this::pass);
        var ticket=tickets.listTickets(user,reservation,0,10).get(0);assertNull(ticket.qrToken());assertNull(ticket.checkinPinCode());
    }
    @Test void createGroupPreservesDualModeInsteadOfNormalizingToQr() throws Exception {
        var response=mvc.perform(post("/api/v1/inventory/groups").header("Authorization","Bearer fixture")
                .contentType("application/json").content(json.writeValueAsBytes(Map.of("code","NEW_MODE","name","New mode court",
                        "totalUnits",1,"basePrice",300000,"minPrice",300000,"maxPrice",300000,"checkinMode","QR_AND_PIN"))))
                .andExpect(status().isCreated()).andReturn().getResponse();
        assertEquals("QR_AND_PIN",json.readTree(response.getContentAsByteArray()).path("checkinMode").asText());
    }
    @Test @Transactional(propagation=org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void realUnverifiedProfileEventPersistsOneTerminalFailureAndNoDelivery() {
        var event=outbox.saveAndFlush(com.yieldengine.entity.OutboxEvent.ofBookingQrEmailRequested(tenant,reservation,null,"Fixture"));
        for(int i=0;i<7;i++) relay.relayPendingEvents();
        var actual=outbox.findById(event.getId()).orElseThrow();
        assertEquals(1,actual.getAttempts());assertNotNull(actual.getFailedAt());assertNull(actual.getPublishedAt());
        assertEquals("PROFILE_EMAIL_VERIFICATION_REQUIRED",actual.getLastErrorCode());
        assertFalse(outbox.findReadyEventIds().contains(event.getId()));
    }
    @Test void inventoryHttpKeepsDualModeAndRejectsUnknownMode() throws Exception {
        String auth="Bearer fixture";
        mvc.perform(patch("/api/v1/inventory/groups/"+group+"/settings").header("Authorization",auth).contentType("application/json").content("{\"checkinMode\":\"QR_AND_PIN\"}"))
                .andExpect(status().isNoContent());
        mvc.perform(patch("/api/v1/tenants/"+tenant+"/settings").header("Authorization",auth).contentType("application/json").content("{\"checkinMode\":\"QR_AND_PIN\"}"))
                .andExpect(status().isOk());
        mvc.perform(patch("/api/v1/inventory/groups/"+group+"/settings").header("Authorization",auth).contentType("application/json").content("{\"checkinMode\":\"BYPASS\"}"))
                .andExpect(status().isBadRequest());
    }
}

/** Run alone on fresh PostgreSQL: migrate existing V61 data instead of an empty final schema. */
@SpringBootTest(properties="spring.flyway.target=61")
class CheckinModeMigrationTest {
    @Autowired JdbcTemplate db; @Autowired javax.sql.DataSource dataSource;
    @Test void v62PreservesExistingModesAndThenAcceptsDualMode() {
        UUID tenant=UUID.randomUUID(),group=UUID.randomUUID();
        db.update("INSERT INTO tenants(id,code,name,checkin_mode) VALUES(?,?,'Migration fixture','MANUAL')",tenant,"MIG_"+tenant);
        db.update("INSERT INTO resource_groups(id,tenant_id,code,name,base_price,min_price,max_price,sport_type_id,checkin_mode) VALUES(?,?,'MIG','Migration court',300000,300000,300000,1,'PIN_COUNTER')",group,tenant);
        assertEquals("61",db.queryForObject("SELECT version FROM flyway_schema_history WHERE success AND version IS NOT NULL ORDER BY installed_rank DESC LIMIT 1",String.class));
        var result=org.flywaydb.core.Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target("62").load().migrate();
        assertEquals(1,result.migrationsExecuted);
        assertEquals("MANUAL",db.queryForObject("SELECT checkin_mode FROM tenants WHERE id=?",String.class,tenant));
        assertEquals("PIN_COUNTER",db.queryForObject("SELECT checkin_mode FROM resource_groups WHERE id=?",String.class,group));
        db.update("UPDATE tenants SET checkin_mode='QR_AND_PIN' WHERE id=?",tenant);
        db.update("UPDATE resource_groups SET checkin_mode='QR_AND_PIN' WHERE id=?",group);
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->db.update("UPDATE tenants SET checkin_mode='INVALID' WHERE id=?",tenant));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->db.update("UPDATE resource_groups SET checkin_mode='INVALID' WHERE id=?",group));
    }
}
