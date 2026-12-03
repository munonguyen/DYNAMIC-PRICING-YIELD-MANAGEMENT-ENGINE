package com.yieldengine.service;

import com.yieldengine.record.ops.EmailDispatchResult;
import com.yieldengine.record.ops.TicketPassSnapshot;
import com.yieldengine.entity.Reservation;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.utils.QrCodeImageUtils;
import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;

/**
 * Orchestrates e-ticket email dispatch over SMTP. Sends numeric PIN emails (without QR)
 * for no-scanner PIN_COUNTER venues and signed QR PNG passes for QR_STAFF venues.
 */
@Slf4j
@Service
public class QrTicketEmailService {

    private final JavaMailSender mailSender;
    private final ReservationRepository reservationRepository;
    private final TicketPassService ticketPassService;
    private final UserRepository users;
    private final ContactVerificationService contactVerification;
    private final TicketEmailTemplateRenderer templateRenderer;
    private final String senderEmail;
    private final boolean mailPasswordConfigured;

    @Autowired
    public QrTicketEmailService(
            @Autowired(required = false) JavaMailSender mailSender,
            ReservationRepository reservationRepository,
            TicketPassService ticketPassService,
            TicketEmailTemplateRenderer templateRenderer,
            @Value("${spring.mail.sender:${spring.mail.username:}}") String senderEmail,
            @Value("${spring.mail.password:}") String mailPassword,
            @Value("${spring.mail.smtp.allow-anonymous:false}") boolean allowAnonymousSmtp,
            UserRepository users,
            ContactVerificationService contactVerification
    ) {
        this.mailSender = mailSender;
        this.users = users;
        this.contactVerification = contactVerification;
        this.reservationRepository = reservationRepository;
        this.ticketPassService = ticketPassService;
        this.templateRenderer = templateRenderer;
        this.senderEmail = StringUtils.hasText(senderEmail) ? senderEmail.trim() : "";
        this.mailPasswordConfigured = allowAnonymousSmtp
                || (StringUtils.hasText(this.senderEmail) && StringUtils.hasText(mailPassword));
    }

    @Transactional(readOnly = true)
    public EmailDispatchResult sendQrTicketEmailForReservation(
            UUID reservationId,
            String explicitRecipientEmail,
            String explicitRecipientName
    ) {
        return sendQrTicketEmailForReservation(reservationId, explicitRecipientEmail, explicitRecipientName, null);
    }

    @Transactional(readOnly = true)
    public EmailDispatchResult sendQrTicketEmailForReservation(
            UUID reservationId,
            String explicitRecipientEmail,
            String explicitRecipientName,
            Locale explicitLocale
    ) {
        Reservation reservation = reservationRepository.findByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException("Reservation not found: " + reservationId));

        Locale effectiveLocale = resolveEffectiveLocale(explicitLocale, reservation);

        if (!"CONFIRMED".equals(reservation.getStatus())) {
            throw new IllegalStateException(Messages.getForLocale(effectiveLocale, "email.ticket.requires_confirmed"));
        }

        var owner = reservation.getUserId() == null ? null : users.findById(reservation.getUserId()).orElse(null);
        if (owner == null || !contactVerification.trustedProfile(owner, "EMAIL")) {
            throw new BusinessConflictException("PROFILE_EMAIL_VERIFICATION_REQUIRED", Messages.get("email.ticket.verified_profile_required"));
        }
        String recipientEmail = owner.getEmail().trim();
        if (StringUtils.hasText(explicitRecipientEmail) && !recipientEmail.equalsIgnoreCase(explicitRecipientEmail.trim())) {
            throw new BusinessConflictException("PROFILE_EMAIL_VERIFICATION_REQUIRED", Messages.get("email.ticket.verified_profile_required"));
        }

        ticketPassService.requirePaymentForPass(reservation);
        TicketPassSnapshot pass = ticketPassService.buildPassSnapshot(reservation);
        String recipientName = StringUtils.hasText(explicitRecipientName)
                ? explicitRecipientName.trim()
                : pass.customerName();

        boolean pinOnly = templateRenderer.isPinOnlyMode(pass);
        byte[] qrPngBytes = pinOnly ? new byte[0] : QrCodeImageUtils.renderQrPng(pass.qrToken(), 320);
        String html = templateRenderer.renderBookingTicketHtml(pass, recipientName, effectiveLocale);

        if (mailSender == null || !mailPasswordConfigured) {
            String offlineNote = pinOnly
                    ? Messages.getForLocale(effectiveLocale, "email.ticket.offline_note.pin")
                    : Messages.getForLocale(effectiveLocale, "email.ticket.offline_note.qr", qrPngBytes.length);
            return new EmailDispatchResult(false, recipientEmail, reservationId, qrPngBytes.length, offlineNote);
        }

        dispatchMimeEmail(recipientEmail, pass.unitNumber(), pass.venueName(), html, qrPngBytes, pinOnly, effectiveLocale);
        String successNote = pinOnly
                ? Messages.getForLocale(effectiveLocale, "email.ticket.sent_note.pin", recipientEmail)
                : Messages.getForLocale(effectiveLocale, "email.ticket.sent_note.qr", recipientEmail);
        return new EmailDispatchResult(true, recipientEmail, reservationId, qrPngBytes.length, successNote);
    }

    private void dispatchMimeEmail(
            String recipientEmail,
            String unitNumber,
            String venueName,
            String html,
            byte[] qrPngBytes,
            boolean pinOnly,
            Locale locale
    ) {
        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, true, StandardCharsets.UTF_8.name());
            helper.setFrom(senderEmail);
            helper.setTo(recipientEmail);
            helper.setSubject(pinOnly
                    ? Messages.getForLocale(locale, "email.ticket.subject.pin", unitNumber, venueName)
                    : Messages.getForLocale(locale, "email.ticket.subject.qr", unitNumber, venueName));
            helper.setText(html, true);
            helper.addInline("arenapulseBrand", new ClassPathResource("brand/arenapulse-logo-light.png"), "image/png");

            if (!pinOnly && qrPngBytes.length > 0) {
                helper.addInline("arenapulseTicketQr", new ByteArrayResource(qrPngBytes), "image/png");
                helper.addAttachment(Messages.getForLocale(locale, "email.ticket.attachment_name", unitNumber),
                        new ByteArrayResource(qrPngBytes), "image/png");
            }

            mailSender.send(mimeMessage);
            log.info("Dispatched {} email to {} for unit {}",
                    pinOnly ? "PIN pass" : "QR ticket", recipientEmail, unitNumber);
        } catch (Exception ex) {
            log.error("Failed dispatching ticket email to {}: {}", recipientEmail, ex.getMessage(), ex);
            throw new IllegalStateException(Messages.getForLocale(locale, "email.ticket.send_failed", ex.getMessage()), ex);
        }
    }

    private static Locale resolveEffectiveLocale(Locale explicitLocale, Reservation reservation) {
        if (explicitLocale != null) {
            return Messages.normalizeLocale(explicitLocale);
        }
        if (org.springframework.context.i18n.LocaleContextHolder.getLocaleContext() != null) {
            return Messages.currentLocale();
        }
        if (reservation.getPolicySnapshot() != null
                && reservation.getPolicySnapshot().get("locale") instanceof String tag
                && !tag.isBlank()) {
            return Messages.normalizeLocale(Locale.forLanguageTag(tag));
        }
        return Messages.currentLocale();
    }
}
