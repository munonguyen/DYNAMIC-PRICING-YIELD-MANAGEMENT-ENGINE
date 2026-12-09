package com.yieldengine.entity;

import com.yieldengine.id.UuidV7Generated;
import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;
import java.util.UUID;
@Entity @Table(name="user_profile_media")
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class UserProfileMedia {
    @Id @UuidV7Generated private UUID id;
    @Column(name="user_id",nullable=false) private UUID userId;
    @Column(nullable=false,length=10) private String kind;
    @Column(nullable=false) private UUID revision;
    @Column(name="storage_key",nullable=false,length=180) private String storageKey;
    @Column(name="content_type",nullable=false,length=30) private String contentType;
    @Column(name="file_size_bytes",nullable=false) private long fileSizeBytes;
    @Column(nullable=false) private int width;
    @Column(nullable=false) private int height;
    @Column(name="updated_at",nullable=false) private Instant updatedAt;
}
