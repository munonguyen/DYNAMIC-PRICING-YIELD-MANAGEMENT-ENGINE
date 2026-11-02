package com.yieldengine.repository;

import com.yieldengine.entity.I18nMessage;
import com.yieldengine.entity.I18nMessageId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface I18nMessageRepository extends JpaRepository<I18nMessage, I18nMessageId> {
    List<I18nMessage> findByIdLocale(String locale);
}

