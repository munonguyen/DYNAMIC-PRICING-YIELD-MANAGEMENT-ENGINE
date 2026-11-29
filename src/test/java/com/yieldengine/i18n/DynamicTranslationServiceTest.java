package com.yieldengine.i18n;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.I18nConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.i18n.LocaleContextHolder;

import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class DynamicTranslationServiceTest {

    @AfterEach
    void resetLocale() {
        LocaleContextHolder.resetLocaleContext();
    }

    @Test
    @DisplayName("DynamicTranslationService builds and resolves bilingual JSONB fields for new entities")
    void buildsAndResolvesBilingualJsonbFields() {
        DynamicTranslationService service = new DynamicTranslationService(new ObjectMapper(), null, "", "");

        Map<String, Map<String, String>> generated = service.buildFieldTranslations(
                null,
                Map.of("name", "Cụm sân Cầu lông Bách Khoa"),
                null
        );
        assertEquals("Cụm sân Cầu lông Bách Khoa", generated.get("vi").get("name"));
        assertTrue(generated.get("en").get("name").contains("Badminton Court Complex"));

        Map<String, Map<String, String>> withOverride = service.buildFieldTranslations(
                generated,
                Map.of("name", "Cụm sân Cầu lông Bách Khoa"),
                Map.of("en", Map.of("name", "Bach Khoa Badminton Arena"))
        );

        LocaleContextHolder.setLocale(Locale.forLanguageTag("vi"));
        assertEquals("Cụm sân Cầu lông Bách Khoa", service.resolveText(withOverride, "name", "Fallback"));

        LocaleContextHolder.setLocale(Locale.ENGLISH);
        assertEquals("Bach Khoa Badminton Arena", service.resolveText(withOverride, "name", "Fallback"));
    }

    @Test
    @DisplayName("DynamicTranslationService translates landmarks and add-ons cleanly")
    void translatesLandmarksAndAddOns() {
        DynamicTranslationService service = new DynamicTranslationService(new ObjectMapper(), null, "", "");
        assertEquals("Reception Desk", service.translate("Quầy lễ tân", "vi", "en"));
        assertEquals("Main Entrance", service.translate("Lối vào chính", "vi", "en"));
        assertTrue(service.translate("Thuê vợt cao cấp", "vi", "en").contains("Racket Rental"));
        String sysName = service.translate("Hệ Thống Quản Lý Sân Thể Thao Tiêu Chuẩn", "vi", "en");
        assertFalse(sysName.toLowerCase().contains("tube"));
        assertTrue(sysName.contains("Sports Venue Management System"));
    }

    @Test
    @DisplayName("DatabaseMessageSource serves hot runtime overrides ahead of properties files")
    void databaseMessageSourceHotOverrides() {
        I18nConfig config = new I18nConfig();
        DatabaseMessageSource source = config.messageSource();

        String baseEn = source.getMessage("auth.invalid_credentials", null, Locale.ENGLISH);
        assertTrue(baseEn.contains("Incorrect username"));

        source.upsertOverride("en", "banner.promo.live", "Weekend 20% off indoor courts");
        assertEquals(
                "Weekend 20% off indoor courts",
                source.getMessage("banner.promo.live", null, Locale.ENGLISH)
        );
        assertEquals(
                Map.of("banner.promo.live", "Weekend 20% off indoor courts"),
                source.getAllOverridesSnapshot("en")
        );
    }

    @Test
    @DisplayName("DynamicTranslationService translates batches of runtime notifications cleanly")
    void translateBatchTranslatesRuntimeNotifications() {
        DynamicTranslationService service = new DynamicTranslationService(new ObjectMapper(), null, "", "");
        String msg1 = "Vé QR điện tử sẵn sàng gửi qua Gmail";
        String msg2 = "Nhắc nhở thời hạn khóa giá & giữ sân 10 phút";
        Map<String, String> result = service.translateBatch(List.of(msg1, msg2, msg1), "vi", "en");

        assertEquals(2, result.size());
        assertTrue(result.get(msg1).contains("Digital QR Pass"));
        assertTrue(result.get(msg2).contains("Rate Lock"));
    }
}

