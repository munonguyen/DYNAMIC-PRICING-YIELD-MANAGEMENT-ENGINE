package com.yieldengine.service;

import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.ServerSetupTest;
import com.yieldengine.record.ops.EmailDispatchResult;
import com.yieldengine.entity.*;
import com.yieldengine.repository.*;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.internet.MimeMessage;
import jakarta.mail.internet.MimeMultipart;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.javamail.JavaMailSenderImpl;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("QR Ticket Email Dispatch (SMTP + ZXing PNG)")
class QrTicketEmailTest {

    @Mock private ReservationRepository reservationRepository;
    @Mock private ResourceGroupRepository resourceGroupRepository;
    @Mock private BookingRepository bookingRepository;
    @Mock private PaymentRepository paymentRepository;
    @Mock private PriceLockTokenService priceLockTokenService;
    @Mock private PricingEngineService pricingEngineService;
    @Mock private UserRepository users;
    @Mock private ContactVerificationService contacts;

    private GreenMail greenMail;
    private QrTicketEmailService emailService;

    @BeforeEach
    void setUp() {
        greenMail = new GreenMail(ServerSetupTest.SMTP);
        greenMail.start();

        JavaMailSenderImpl sender = new JavaMailSenderImpl();
        sender.setHost("localhost");
        sender.setPort(greenMail.getSmtp().getPort());

        TicketPassService ticketPassService = new TicketPassService(
                resourceGroupRepository,
                bookingRepository,
                paymentRepository,
                priceLockTokenService,
                pricingEngineService
        );
        emailService = new QrTicketEmailService(
                sender,
                reservationRepository,
                ticketPassService,
                new TicketEmailTemplateRenderer(),
                "arenapulse-tickets@arenapulse.vn",
                "",
                true,
                users,
                contacts
        );
    }

    @AfterEach
    void tearDown() {
        if (greenMail != null) {
            greenMail.stop();
        }
    }

    @Test
    @DisplayName("Dispatches one related inline QR image over loopback SMTP without image attachments")
    void sendsRealMimeQrTicketEmailToMunonguyen2005() throws Exception {
        UUID tenantId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID bookingId = UUID.randomUUID();
        UUID reservationId = UUID.randomUUID();
        UUID qrJti = UUID.randomUUID();
        Instant slotStart = Instant.now().plus(2, ChronoUnit.DAYS);

        Tenant tenant = Tenant.builder().id(tenantId).code("CV_HN").name("ArenaPulse Hà Nội").address("Số 1 Đại Cồ Việt").build();
        ResourceGroup group = ResourceGroup.builder()
                .tenant(tenant).code("PB_01").name("Cụm 10 Sân Pickleball").noshowGraceMinutes(15)
                .basePrice(200_000L).minPrice(120_000L).maxPrice(350_000L).build();
        group.setId(groupId);

        Unit unit = Unit.builder().tenantId(tenantId).resourceGroup(group).unitNumber("SAN_04").status("ACTIVE").build();
        Booking booking = Booking.builder()
                .tenant(tenant).userId(UUID.randomUUID())
                .contactName("Nguyễn Muno").contactEmail("munonguyen2005@gmail.com")
                .totalAmount(200_000L).depositTotal(70_000L).build();
        booking.setId(bookingId);

        Reservation res = Reservation.builder()
                .id(new ReservationId(reservationId, slotStart))
                .tenantId(tenantId).groupId(groupId).bookingId(bookingId)
                .unit(unit).status("CONFIRMED").lockedPrice(200_000L)
                .depositAmount(70_000L).qrJti(qrJti).build();

        Payment deposit = Payment.builder()
                .tenant(tenant).booking(booking).provider("PAYOS")
                .providerRef("PY_EMAIL_123").paymentType("DEPOSIT").amount(70_000L).status("SUCCESS").build();

        res.setUserId(booking.getUserId());
        User owner = User.builder().email(booking.getContactEmail()).build();
        owner.setId(booking.getUserId());
        when(users.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(contacts.trustedProfile(owner, "EMAIL")).thenReturn(true);
        when(reservationRepository.findByReservationId(reservationId)).thenReturn(Optional.of(res));
        when(bookingRepository.findById(bookingId)).thenReturn(Optional.of(booking));
        when(resourceGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(paymentRepository.sumSuccessfulPaidByBookingId(bookingId)).thenReturn(70_000L);
        when(paymentRepository.sumSuccessfulEscrowByBookingId(bookingId)).thenReturn(70_000L);
        when(pricingEngineService.getActiveQrKeyId()).thenReturn("QR_KEY_2026_V1");
        when(priceLockTokenService.generateQrToken(any(), any(), any(), any(), any(), any()))
                .thenReturn("eyJwbGFjZWhvbGRlciI6InFyIn0.SIGNATURE_HMAC");

        EmailDispatchResult result =
                emailService.sendQrTicketEmailForReservation(reservationId, "munonguyen2005@gmail.com", "Nguyễn Muno");

        assertTrue(result.sentOverSmtp());
        assertEquals("munonguyen2005@gmail.com", result.recipientEmail());
        assertTrue(result.qrPngBytes() > 200);

        MimeMessage[] received = greenMail.getReceivedMessages();
        assertEquals(1, received.length);
        assertEquals("munonguyen2005@gmail.com", received[0].getAllRecipients()[0].toString());
        assertTrue(received[0].getSubject().contains("SAN_04"));

        assertInstanceOf(MimeMultipart.class, received[0].getContent());
        MimeMultipart rootMultipart = (MimeMultipart) received[0].getContent();
        assertTrue(rootMultipart.getCount() >= 2);
        List<Part> parts = mimeParts(received[0]);
        assertTrue(parts.stream().anyMatch(part -> hasContentId(part, "arenapulseBrand")));
        assertTrue(parts.stream().anyMatch(part -> hasContentId(part, "arenapulseTicketQr")));
        Part htmlPart = parts.stream().filter(part -> {
            try { return part.isMimeType("text/html"); } catch (Exception error) { throw new AssertionError(error); }
        }).findFirst().orElseThrow();
        assertFalse(htmlPart.getContent().toString().contains("482913"));
        org.mockito.Mockito.verify(priceLockTokenService, org.mockito.Mockito.never()).deriveCheckInPin(any(), any());
        assertInlineMime(received[0], true);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"PIN_COUNTER", "MANUAL", "QR_AND_PIN"})
    @DisplayName("Dispatches mode-specific related email with no separate attachments")
    void sendsPinOnlyEmailWithoutQrForNoScannerVenue(String mode) throws Exception {
        boolean dual = "QR_AND_PIN".equals(mode);
        UUID tenantId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID bookingId = UUID.randomUUID();
        UUID reservationId = UUID.randomUUID();
        UUID qrJti = UUID.randomUUID();
        Instant slotStart = Instant.now().plus(2, ChronoUnit.DAYS);

        Tenant tenant = Tenant.builder().id(tenantId).code("PIN_SAN").name("Sân Tự Quản").address("Hà Nội")
                .checkinMode("PIN_COUNTER").build();
        ResourceGroup group = ResourceGroup.builder()
                .tenant(tenant).code("PB_PIN").name("Cụm Không Máy Quét").noshowGraceMinutes(15)
                .basePrice(180_000L).minPrice(120_000L).maxPrice(260_000L).checkinMode(mode).build();
        group.setId(groupId);

        Unit unit = Unit.builder().tenantId(tenantId).resourceGroup(group).unitNumber("SAN_02").status("ACTIVE").build();
        Booking booking = Booking.builder()
                .tenant(tenant).userId(UUID.randomUUID())
                .contactName("Trần Hoàng Bách").contactEmail("bach@gmail.com")
                .totalAmount(180_000L).depositTotal(60_000L).build();
        booking.setId(bookingId);

        Reservation res = Reservation.builder()
                .id(new ReservationId(reservationId, slotStart))
                .tenantId(tenantId).groupId(groupId).bookingId(bookingId)
                .unit(unit).status("CONFIRMED").lockedPrice(180_000L)
                .depositAmount(60_000L).qrJti(qrJti).build();

        res.setUserId(booking.getUserId());
        User owner = User.builder().email(booking.getContactEmail()).build();
        owner.setId(booking.getUserId());
        when(users.findById(owner.getId())).thenReturn(Optional.of(owner));
        when(contacts.trustedProfile(owner, "EMAIL")).thenReturn(true);
        when(reservationRepository.findByReservationId(reservationId)).thenReturn(Optional.of(res));
        when(bookingRepository.findById(bookingId)).thenReturn(Optional.of(booking));
        when(resourceGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(paymentRepository.sumSuccessfulPaidByBookingId(bookingId)).thenReturn(60_000L);
        when(paymentRepository.sumSuccessfulEscrowByBookingId(bookingId)).thenReturn(60_000L);
        when(priceLockTokenService.deriveCheckInPin(reservationId, qrJti)).thenReturn("651905");
        if (dual) {
            when(pricingEngineService.getActiveQrKeyId()).thenReturn("QR_KEY_2026_V1");
            when(priceLockTokenService.generateQrToken(any(), any(), any(), any(), any(), any())).thenReturn("fixture-signed-qr");
        }

        EmailDispatchResult result =
                emailService.sendQrTicketEmailForReservation(reservationId, "bach@gmail.com", "Trần Hoàng Bách");

        assertTrue(result.sentOverSmtp());
        assertEquals(dual, result.qrPngBytes() > 0);
        MimeMessage[] received = greenMail.getReceivedMessages();
        assertEquals(1, received.length);
        if (!dual) assertTrue(received[0].getSubject().contains("Mã số nhận sân"));
        List<Part> parts = mimeParts(received[0]);
        Part html = parts.stream().filter(part -> {
            try {
                return part.isMimeType("text/html");
            } catch (Exception error) {
                throw new AssertionError(error);
            }
        }).findFirst().orElseThrow();
        String body = html.getContent().toString();
        assertTrue(body.contains("651905"));
        assertEquals(dual, body.contains("arenapulseTicketQr"));
        assertFalse(body.contains("{{"));
        assertFalse(body.contains("CODEX INTEGRATION GUIDE"));
        assertTrue(body.contains("cid:arenapulseBrand"));
        Part brand = parts.stream().filter(part -> hasContentId(part, "arenapulseBrand")).findFirst().orElseThrow();
        assertTrue(brand.isMimeType("image/png"));
        assertNotNull(javax.imageio.ImageIO.read(brand.getInputStream()));
        assertEquals(dual, parts.stream().anyMatch(part -> hasContentId(part, "arenapulseTicketQr")));
        assertInlineMime(received[0], dual);
    }

    private static void assertInlineMime(MimeMessage message, boolean includesQr) throws Exception {
        assertTrue(message.isMimeType("multipart/related"), message.getContentType());
        List<Part> parts = mimeParts(message);
        assertEquals(1, parts.stream().filter(part -> hasContentId(part, "arenapulseBrand")).count());
        assertEquals(includesQr ? 1 : 0,
                parts.stream().filter(part -> hasContentId(part, "arenapulseTicketQr")).count());
        int htmlCount = 0, pngCount = 0;
        for (Part part : parts) {
            assertNotEquals(Part.ATTACHMENT, part.getDisposition());
            assertFalse(part.isMimeType("multipart/mixed"));
            if (part.isMimeType("image/png")) {
                pngCount++;
                assertEquals(Part.INLINE, part.getDisposition());
                assertNotNull(javax.imageio.ImageIO.read(part.getInputStream()));
            }
            if (part.isMimeType("text/html")) {
                htmlCount++;
                String body = part.getContent().toString();
                assertEquals(includesQr ? 1 : 0, body.split("cid:arenapulseTicketQr", -1).length - 1);
                assertTrue(body.contains("white-space:nowrap;\">arenapulse.online</a>"));
            }
        }
        assertEquals(1, htmlCount);
        assertEquals(includesQr ? 2 : 1, pngCount); // Brand plus exactly one QR only in QR-capable modes.
    }

    private static List<Part> mimeParts(Part part) throws Exception {
        List<Part> parts = new ArrayList<>();
        parts.add(part);
        if (part.getContent() instanceof Multipart multipart) {
            for (int index = 0; index < multipart.getCount(); index++) {
                parts.addAll(mimeParts(multipart.getBodyPart(index)));
            }
        }
        return parts;
    }

    private static boolean hasContentId(Part part, String contentId) {
        try {
            String[] values = part.getHeader("Content-ID");
            return values != null && List.of(values).contains("<" + contentId + ">");
        } catch (Exception error) {
            throw new AssertionError(error);
        }
    }

    @Test
    void rejectsUnverifiedEmailAndNeverSendsToAnArbitraryRecipient() {
        UUID reservationId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Reservation reservation = Reservation.builder().id(new ReservationId(reservationId, Instant.now()))
                .userId(userId).status("CONFIRMED").build();
        User owner = User.builder().email("verified@example.test").build();
        owner.setId(userId);
        when(reservationRepository.findByReservationId(reservationId)).thenReturn(Optional.of(reservation));
        when(users.findById(userId)).thenReturn(Optional.of(owner));
        var unverified = assertThrows(com.yieldengine.exception.BusinessConflictException.class,
                () -> emailService.sendQrTicketEmailForReservation(reservationId, null, null));
        assertEquals(409, unverified.getStatus().value());
        when(contacts.trustedProfile(owner, "EMAIL")).thenReturn(true);
        assertThrows(com.yieldengine.exception.BusinessConflictException.class,
                () -> emailService.sendQrTicketEmailForReservation(reservationId, "other@example.test", null));
        assertEquals(0, greenMail.getReceivedMessages().length);
    }

}
