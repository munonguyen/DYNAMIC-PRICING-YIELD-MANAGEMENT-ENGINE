package com.yieldengine.service;

import com.yieldengine.entity.OutboxEvent;
import com.yieldengine.enums.CheckinMode;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ErrorCode;
import com.yieldengine.record.ops.TicketPassSnapshot;
import com.yieldengine.repository.*;
import com.yieldengine.service.worker.OutboxRelayScheduler;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;

class TicketModeContractTest {
    @ParameterizedTest @ValueSource(strings={"QR_STAFF","PIN_COUNTER","MANUAL","QR_AND_PIN"})
    void emailContainsExactlyModeCredentialsAndEscapesUserContent(String mode) {
        var pass=TicketPassSnapshot.builder().reservationId(UUID.randomUUID()).qrJti(UUID.randomUUID())
                .qrToken("fixture-token").checkinPinCode("651905").checkinMode(mode)
                .venueName("<img src=x onerror=alert(1)>").venueAddress("Fixture address")
                .groupName("Fixture group").unitNumber("01").slotStart(Instant.parse("2026-12-04T08:00:00Z"))
                .lockedPrice(300000).paidAmount(90000).remainingAtVenue(210000).build();
        for (Locale locale:List.of(Locale.ENGLISH,Locale.forLanguageTag("vi"))) {
            String html=new TicketEmailTemplateRenderer().renderBookingTicketHtml(pass,"<script>bad</script>",locale);
            assertEquals(CheckinMode.resolve(mode).allowsQr(),html.contains("cid:arenapulseTicketQr"));
            assertEquals(CheckinMode.resolve(mode).allowsPin(),html.contains("651905"));
            assertTrue(html.contains("&lt;script&gt;"));assertFalse(html.contains("<script>"));
            assertFalse(html.contains("<img src=x"));assertFalse(html.contains("{{"));
            assertFalse(html.contains("CODEX INTEGRATION GUIDE"));assertFalse(html.contains("email.ticket."));
            assertTrue(html.contains("lang=\""+locale.getLanguage()+"\""));
        }
    }

    @Test void permanentProfileProofFailureStopsAfterFirstAttemptWithoutClaimingDelivery() {
        var events=mock(OutboxEventRepository.class);var mail=mock(QrTicketEmailService.class);
        var tx=mock(PlatformTransactionManager.class);
        when(tx.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        var event=OutboxEvent.ofBookingQrEmailRequested(UUID.randomUUID(),UUID.randomUUID(),null,"Fixture");event.setId(7L);
        when(events.findReadyEventIds()).thenAnswer(call->event.getFailedAt()==null?List.of(7L):List.of());
        when(events.lockReadyEvent(7L)).thenReturn(Optional.of(event));when(events.findById(7L)).thenReturn(Optional.of(event));
        when(events.save(any())).thenAnswer(call->call.getArgument(0));
        when(mail.sendQrTicketEmailForReservation(any(),isNull(),any(),any())).thenThrow(new BusinessConflictException(ErrorCode.PROFILE_EMAIL_VERIFICATION_REQUIRED));
        var relay=new OutboxRelayScheduler(events,mock(TimeSlotRepository.class),mock(PricingEngineService.class),mail,tx);
        assertEquals(0,relay.relayPendingEvents());assertEquals(1,event.getAttempts());
        assertNotNull(event.getFailedAt());assertNull(event.getPublishedAt());
        assertEquals("PROFILE_EMAIL_VERIFICATION_REQUIRED",event.getLastErrorCode());
        relay.relayPendingEvents();verify(mail,times(1)).sendQrTicketEmailForReservation(any(),isNull(),any(),any());
    }

    @Test void smtpTransportFailureStillUsesBoundedRetry() {
        var events=mock(OutboxEventRepository.class);var mail=mock(QrTicketEmailService.class);
        var tx=mock(PlatformTransactionManager.class);when(tx.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        var event=OutboxEvent.ofBookingQrEmailRequested(UUID.randomUUID(),UUID.randomUUID(),null,"Fixture");event.setId(8L);
        when(events.findReadyEventIds()).thenReturn(List.of(8L));when(events.lockReadyEvent(8L)).thenReturn(Optional.of(event));
        when(events.findById(8L)).thenReturn(Optional.of(event));when(events.save(any())).thenAnswer(call->call.getArgument(0));
        when(mail.sendQrTicketEmailForReservation(any(),isNull(),any(),any())).thenThrow(new IllegalStateException("Fixture SMTP outage"));
        var relay=new OutboxRelayScheduler(events,mock(TimeSlotRepository.class),mock(PricingEngineService.class),mail,tx);
        relay.relayPendingEvents();assertEquals(1,event.getAttempts());assertNull(event.getFailedAt());assertNull(event.getPublishedAt());
        assertTrue(event.getNextAttemptAt().isAfter(Instant.now()));
    }
}
