package com.yieldengine.service;

import com.yieldengine.i18n.Messages;
import com.yieldengine.record.ops.TicketPassSnapshot;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;

/**
 * Loads the externalized HTML ticket email template and renders strictly mode-specific
 * verification passes: QR only, counter PIN only, or either credential for dual-mode venues.
 */
@Component
public class TicketEmailTemplateRenderer {

    private static final String TEMPLATE_PATH = "templates/email/booking-ticket-pass.html";
    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final String cachedTemplate;

    public TicketEmailTemplateRenderer() {
        this.cachedTemplate = loadTemplate(TEMPLATE_PATH);
    }

    public boolean isPinOnlyMode(TicketPassSnapshot pass) {
        return "PIN_COUNTER".equalsIgnoreCase(pass.checkinMode())
                || "MANUAL".equalsIgnoreCase(pass.checkinMode());
    }

    public String renderBookingTicketHtml(
            TicketPassSnapshot pass,
            String recipientName
    ) {
        return renderBookingTicketHtml(pass, recipientName, Messages.currentLocale());
    }

    public String renderBookingTicketHtml(
            TicketPassSnapshot pass,
            String recipientName,
            Locale locale
    ) {
        Locale effectiveLocale = Messages.normalizeLocale(locale);
        var mode = com.yieldengine.enums.CheckinMode.resolve(pass.checkinMode());
        boolean pinOnly = isPinOnlyMode(pass);
        boolean both = mode == com.yieldengine.enums.CheckinMode.QR_AND_PIN;
        String passHeading = Messages.getForLocale(
                effectiveLocale,
                both ? "email.ticket.heading.both" : pinOnly ? "email.ticket.heading.pin" : "email.ticket.heading.qr"
        );
        String checkinModeLabel = Messages.getForLocale(
                effectiveLocale,
                both ? "email.ticket.mode.both" : pinOnly ? "email.ticket.mode.pin" : "email.ticket.mode.qr"
        );
        String verificationBlock = both ? buildQrAndPinBlock(pass, effectiveLocale) : pinOnly
                ? buildNumericPinBlock(pass.checkinPinCode(), effectiveLocale)
                : buildQrBlock(String.valueOf(pass.qrJti()), effectiveLocale);

        DateTimeFormatter dateFmt = DateTimeFormatter
                .ofPattern(Messages.getForLocale(effectiveLocale, "email.ticket.date_pattern"), effectiveLocale)
                .withZone(VN_ZONE);

        Map<String, String> values = Map.ofEntries(
                Map.entry("language", escape(effectiveLocale.getLanguage())),
                Map.entry("brandTagline", escape(Messages.getForLocale(effectiveLocale, "email.ticket.brand_tagline"))),
                Map.entry("confirmedLabel", escape(Messages.getForLocale(effectiveLocale, "email.ticket.confirmed"))),
                Map.entry("passHeading", escape(passHeading)),
                Map.entry("greetingPrefix", escape(Messages.getForLocale(effectiveLocale, "email.ticket.greeting_prefix"))),
                Map.entry("greetingSuffix", escape(Messages.getForLocale(effectiveLocale, "email.ticket.greeting_suffix"))),
                Map.entry("customerName", escape(recipientName)),
                Map.entry("labelVenue", escape(Messages.getForLocale(effectiveLocale, "email.ticket.label.venue"))),
                Map.entry("labelAddress", escape(Messages.getForLocale(effectiveLocale, "email.ticket.label.address"))),
                Map.entry("labelGroup", escape(Messages.getForLocale(effectiveLocale, "email.ticket.label.group"))),
                Map.entry("labelUnit", escape(Messages.getForLocale(effectiveLocale, "email.ticket.label.unit"))),
                Map.entry("labelSlotTime", escape(Messages.getForLocale(effectiveLocale, "email.ticket.label.slot_time"))),
                Map.entry("labelCheckinMode", escape(Messages.getForLocale(effectiveLocale, "email.ticket.label.checkin_mode"))),
                Map.entry("labelTotalPrice", escape(Messages.getForLocale(effectiveLocale, "email.ticket.label.total_price"))),
                Map.entry("labelPaidOnline", escape(Messages.getForLocale(effectiveLocale, "email.ticket.label.paid_online"))),
                Map.entry("labelRemainingAtVenue", escape(Messages.getForLocale(effectiveLocale, "email.ticket.label.remaining_at_venue"))),
                Map.entry("venueName", escape(pass.venueName())),
                Map.entry("venueAddress", escape(pass.venueAddress())),
                Map.entry("groupName", escape(pass.groupName())),
                Map.entry("unitNumber", escape(pass.unitNumber())),
                Map.entry("slotLabel", escape(dateFmt.format(pass.slotStart()))),
                Map.entry("checkinModeLabel", escape(checkinModeLabel)),
                Map.entry("lockedPrice", formatVnd(pass.lockedPrice(), effectiveLocale)),
                Map.entry("paidAmount", formatVnd(pass.paidAmount(), effectiveLocale)),
                Map.entry("remainingAtVenue", formatVnd(pass.remainingAtVenue(), effectiveLocale)),
                Map.entry("verificationBlock", verificationBlock),
                Map.entry("footerReminder", escape(Messages.getForLocale(effectiveLocale, "email.ticket.footer_reminder")))
        );

        // Substitute template tokens once; user text containing a token is never reinterpreted.
        return java.util.regex.Pattern.compile("\\{\\{(\\w+)\\}\\}").matcher(cachedTemplate)
                .replaceAll(match -> java.util.regex.Matcher.quoteReplacement(
                        java.util.Objects.requireNonNull(values.get(match.group(1)), "Unknown ticket template token")));
    }

    private static String buildNumericPinBlock(String checkinPinCode, Locale locale) {
        return """
                <div style="margin:20px 0 0; padding:20px; border-radius:16px; background:#F4F8F4; border:1px solid #16422C33; text-align:center;">
                  <div style="font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.9px; color:#16422C;">%s</div>
                  <div style="margin-top:8px; font-size:32px; font-weight:800; letter-spacing:8px; color:#0F172A; font-family:monospace;">%s</div>
                  <div style="margin-top:8px; font-size:12px; color:#475569;">%s</div>
                </div>
                """.formatted(
                escape(Messages.getForLocale(locale, "email.ticket.pin_block.title")),
                escape(checkinPinCode),
                escape(Messages.getForLocale(locale, "email.ticket.pin_block.hint"))
        );
    }

    private static String buildQrAndPinBlock(TicketPassSnapshot pass, Locale locale) {
        return buildQrBlock(String.valueOf(pass.qrJti()), locale)
                + buildNumericPinBlock(pass.checkinPinCode(), locale)
                + "<p style=\"text-align:center;font-size:12px;color:#475569;\">"
                + escape(Messages.getForLocale(locale, "email.ticket.both_hint")) + "</p>";
    }

    private static String buildQrBlock(String qrJti, Locale locale) {
        return """
                <div style="text-align:center; margin:20px 0 0; padding:20px; border:1px dashed #CBD5E1; border-radius:16px;">
                  <img src="cid:arenapulseTicketQr" alt="ArenaPulse QR Check-in" width="210" height="210" style="display:block; margin:0 auto;" />
                  <div style="margin-top:10px; font-size:12px; color:#475569;">%s</div>
                  <div style="margin-top:4px; font-size:11px; color:#94A3B8;">%s</div>
                </div>
                """.formatted(
                escape(Messages.getForLocale(locale, "email.ticket.qr_block.hint")),
                escape(Messages.getForLocale(locale, "email.ticket.qr_block.ticket_id", qrJti))
        );
    }

    private static String escape(String raw) {
        return raw == null ? "" : HtmlUtils.htmlEscape(raw);
    }

    private static String formatVnd(long amount, Locale locale) {
        String formatted = String.format(Locale.US, "%,d", amount);
        return Messages.getForLocale(locale, "email.ticket.currency_format", formatted);
    }

    private static String loadTemplate(String path) {
        try {
            ClassPathResource resource = new ClassPathResource(path);
            return new String(resource.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException ex) {
            throw new IllegalStateException("Unable to load email template: " + path, ex);
        }
    }
}
