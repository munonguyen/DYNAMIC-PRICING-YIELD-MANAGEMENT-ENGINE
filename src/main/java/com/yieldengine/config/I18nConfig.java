package com.yieldengine.config;

import com.yieldengine.i18n.DatabaseMessageSource;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.support.ReloadableResourceBundleMessageSource;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;

/**
 * Bilingual i18n configuration (Vietnamese default + English via Accept-Language header)
 * backed by hot-reloadable DatabaseMessageSource + classpath properties.
 */
@Configuration
public class I18nConfig {

    public static final Locale DEFAULT_LOCALE = Locale.forLanguageTag("vi");
    public static final List<Locale> SUPPORTED_LOCALES = List.of(
            DEFAULT_LOCALE,
            Locale.ENGLISH,
            Locale.US,
            Locale.UK
    );

    @Bean
    public DatabaseMessageSource messageSource() {
        ReloadableResourceBundleMessageSource bundle = new ReloadableResourceBundleMessageSource();
        bundle.setBasename("classpath:messages");
        bundle.setDefaultEncoding(StandardCharsets.UTF_8.name());
        bundle.setFallbackToSystemLocale(false);
        bundle.setDefaultLocale(DEFAULT_LOCALE);
        bundle.setCacheSeconds(300);
        return new DatabaseMessageSource(bundle);
    }

    @Bean(name = "localeResolver")
    public LocaleResolver localeResolver() {
        AcceptHeaderLocaleResolver resolver = new AcceptHeaderLocaleResolver();
        resolver.setDefaultLocale(DEFAULT_LOCALE);
        resolver.setSupportedLocales(SUPPORTED_LOCALES);
        return resolver;
    }

    @Bean
    public LocalValidatorFactoryBean getValidator(MessageSource messageSource) {
        LocalValidatorFactoryBean bean = new LocalValidatorFactoryBean();
        bean.setValidationMessageSource(messageSource);
        return bean;
    }
}

