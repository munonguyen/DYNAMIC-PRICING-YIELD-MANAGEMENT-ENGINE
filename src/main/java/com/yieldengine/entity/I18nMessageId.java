package com.yieldengine.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.*;

import java.io.Serializable;

@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode
public class I18nMessageId implements Serializable {

    @Column(name = "message_key", nullable = false, length = 160)
    private String messageKey;

    @Column(nullable = false, length = 10)
    private String locale;
}

