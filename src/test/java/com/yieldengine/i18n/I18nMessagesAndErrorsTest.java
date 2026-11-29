package com.yieldengine.i18n;

import com.yieldengine.config.I18nConfig;
import com.yieldengine.exception.GlobalExceptionHandler;
import com.yieldengine.exception.UnauthorizedException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

import java.util.List;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class I18nMessagesAndErrorsTest {

    @AfterEach
    void resetLocale() {
        LocaleContextHolder.resetLocaleContext();
    }

    @Test
    @DisplayName("Messages resolves Vietnamese by default and English when Locale is en")
    void messagesSwitchesBetweenViAndEn() {
        LocaleContextHolder.setLocale(Locale.forLanguageTag("vi"));
        assertTrue(Messages.get("auth.invalid_credentials").contains("Tên đăng nhập hoặc mật khẩu"));
        assertTrue(Messages.get("auth.account_locked_now", 15).contains("15 phút"));
        assertTrue(Messages.get("error.db_unavailable").contains("cơ sở dữ liệu"));

        LocaleContextHolder.setLocale(Locale.ENGLISH);
        assertTrue(Messages.get("auth.invalid_credentials").contains("Incorrect username or password"));
        assertTrue(Messages.get("auth.account_locked_now", 15).contains("15 minutes"));
        assertTrue(Messages.get("error.db_unavailable").contains("Database service"));

        // Verify Spring bean DatabaseMessageSource resolves parameterized keys cleanly without falling back to raw keys
        DatabaseMessageSource dbSource = new I18nConfig().messageSource();
        String enAttempts = dbSource.getMessage(
                "auth.invalid_credentials_attempts_left",
                new Object[]{2},
                "auth.invalid_credentials_attempts_left",
                Locale.ENGLISH
        );
        assertFalse(enAttempts.contains("auth."));
        assertTrue(enAttempts.contains("2 attempt(s) left"));

        String viAttempts = dbSource.getMessage(
                "auth.invalid_credentials_attempts_left",
                new Object[]{2},
                "auth.invalid_credentials_attempts_left",
                Locale.forLanguageTag("vi")
        );
        assertFalse(viAttempts.contains("auth."));
        assertTrue(viAttempts.contains("2 lần thử"));
    }

    @Test
    @DisplayName("GlobalExceptionHandler returns bilingual ErrorResponse with error code based on Accept-Language")
    void mockMvcAcceptLanguageSwitchesErrorResponses() throws Exception {
        AcceptHeaderLocaleResolver localeResolver = new AcceptHeaderLocaleResolver();
        localeResolver.setDefaultLocale(Locale.forLanguageTag("vi"));
        localeResolver.setSupportedLocales(List.of(Locale.forLanguageTag("vi"), Locale.ENGLISH));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(new ProbeController())
                .setControllerAdvice(new GlobalExceptionHandler())
                .setLocaleResolver(localeResolver)
                .build();

        mvc.perform(get("/probe/unauth").header("Accept-Language", "vi"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTH_INVALID_CREDENTIALS"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("Tên đăng nhập")));

        mvc.perform(get("/probe/unauth").header("Accept-Language", "en"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTH_INVALID_CREDENTIALS"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("Incorrect username or password")));

        mvc.perform(get("/probe/db-down").header("Accept-Language", "en"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("DB_UNAVAILABLE"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("Database service")));

        mvc.perform(post("/probe/validate")
                        .header("Accept-Language", "en")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"\",\"email\":\"bad\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.validationErrors.username").exists())
                .andExpect(jsonPath("$.validationErrors.email").exists());
    }

    @RestController
    static class ProbeController {
        @GetMapping("/probe/unauth")
        public void unauth() {
            throw new UnauthorizedException("AUTH_INVALID_CREDENTIALS", Messages.get("auth.invalid_credentials"));
        }

        @GetMapping("/probe/db-down")
        public void dbDown() {
            throw new DataAccessResourceFailureException("Simulated outage");
        }

        @PostMapping("/probe/validate")
        public void validate(@Valid @RequestBody ProbePayload payload) {
        }
    }

    record ProbePayload(@NotBlank String username, @Email String email) {
    }
}

