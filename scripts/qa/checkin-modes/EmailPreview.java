import com.yieldengine.record.ops.TicketPassSnapshot;
import com.yieldengine.service.TicketEmailTemplateRenderer;
import com.yieldengine.utils.QrCodeImageUtils;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;

/** Render the actual compiled email renderer with inert fixture credentials; no SMTP. */
class EmailPreview {
    public static void main(String[] args) throws Exception {
        Path out=Path.of(args[0]);Files.createDirectories(out);
        String logo=Base64.getEncoder().encodeToString(EmailPreview.class.getResourceAsStream("/brand/arenapulse-logo-light.png").readAllBytes());
        String qr=Base64.getEncoder().encodeToString(QrCodeImageUtils.renderQrPng("INERT-FIXTURE-NOT-A-VALID-TICKET",320));
        for(String mode:List.of("QR_STAFF","PIN_COUNTER","QR_AND_PIN")) {
            for(Locale locale:List.of(Locale.ENGLISH,Locale.forLanguageTag("vi"))) {
                var pass=TicketPassSnapshot.builder().reservationId(UUID.fromString("00000000-0000-0000-0000-000000000001"))
                    .qrJti(UUID.fromString("00000000-0000-0000-0000-000000000002"))
                    .qrToken("INERT-FIXTURE-NOT-A-VALID-TICKET").checkinPinCode("651905").checkinMode(mode)
                    .venueName("ArenaPulse — Fixture Venue").venueAddress("Fixture address, Thành phố Hồ Chí Minh")
                    .groupName("Sân Pickleball — Fixture Court").unitNumber("04")
                    .slotStart(Instant.parse("2026-12-04T09:00:00Z")).lockedPrice(300000).paidAmount(90000).remainingAtVenue(210000).build();
                String html=new TicketEmailTemplateRenderer().renderBookingTicketHtml(pass,"Fixture Guest",locale);
                String name=mode.toLowerCase(Locale.ROOT)+"-"+locale.getLanguage();
                Files.writeString(out.resolve(name+"-mime.html"),html);
                Files.writeString(out.resolve(name+".html"),html.replace("cid:arenapulseBrand","data:image/png;base64,"+logo)
                    .replace("cid:arenapulseTicketQr","data:image/png;base64,"+qr));
            }
        }
    }
}
