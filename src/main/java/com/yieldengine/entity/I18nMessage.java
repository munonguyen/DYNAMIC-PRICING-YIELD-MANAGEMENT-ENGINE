package com.yieldengine.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;

@Entity
@Table(name = "i18n_messages")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class I18nMessage {

    @EmbeddedId
    private I18nMessageId id;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String content;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}

