package com.yieldengine.service;

import com.yieldengine.builder.MarketplaceAndInventoryBuilder;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.entity.ResourceGroupMedia;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.marketplace.CourtMediaDto;
import com.yieldengine.record.marketplace.MediaBinaryPayload;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.ResourceGroupMediaRepository;
import com.yieldengine.repository.ResourceGroupRepository;
import com.yieldengine.utils.MediaImageBinaryUtils;
import com.yieldengine.utils.MediaImageBinaryUtils.ValidatedImage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
public class CourtMediaStorageService {

    public static final String SOURCE_LOCAL_DISK = "LOCAL_DISK";
    public static final String SOURCE_STATIC_ASSET = "STATIC_ASSET";

    private final ResourceGroupRepository resourceGroupRepository;
    private final ResourceGroupMediaRepository mediaRepository;
    private final AuditLogService auditLogService;
    private final Path storageRootDir;
    private final int maxFilesPerGroup;

    @Autowired
    public CourtMediaStorageService(
            ResourceGroupRepository resourceGroupRepository,
            ResourceGroupMediaRepository mediaRepository,
            AuditLogService auditLogService,
            @Value("${storage.media.base-dir:./data/uploads/courts}") String mediaBaseDir,
            @Value("${storage.media.max-files-per-group:12}") int maxFilesPerGroup
    ) {
        this.resourceGroupRepository = resourceGroupRepository;
        this.mediaRepository = mediaRepository;
        this.auditLogService = auditLogService;
        this.storageRootDir = Paths.get(mediaBaseDir).toAbsolutePath().normalize();
        this.maxFilesPerGroup = Math.max(1, maxFilesPerGroup);
    }

    @Transactional(readOnly = true)
    public List<CourtMediaDto> listMediaForGroup(UUID groupId) {
        if (!resourceGroupRepository.existsById(groupId)) {
            throw new ResourceNotFoundException("ResourceGroup not found: " + groupId);
        }
        return mediaRepository
                .findByResourceGroupIdOrderByCoverDescDisplayOrderAscCreatedAtAsc(groupId)
                .stream()
                .map(CourtMediaStorageService::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<UUID, List<CourtMediaDto>> listMediaGroupedByGroupIds(Collection<UUID> groupIds) {
        if (groupIds == null || groupIds.isEmpty()) {
            return Map.of();
        }
        return mediaRepository
                .findByResourceGroupIdInOrderByCoverDescDisplayOrderAscCreatedAtAsc(groupIds)
                .stream()
                .map(CourtMediaStorageService::toDto)
                .collect(Collectors.groupingBy(
                        CourtMediaDto::groupId,
                        LinkedHashMap::new,
                        Collectors.toList()
                ));
    }

    @Transactional
    public CourtMediaDto uploadCourtPhoto(
            UUID groupId,
            MultipartFile file,
            String caption,
            boolean requestedCover,
            SessionPrincipal actor
    ) {
        ResourceGroup group = requireGroupForMediaMutation(groupId);

        long existingCount = mediaRepository.countByResourceGroupId(groupId);
        if (existingCount >= maxFilesPerGroup) {
            throw new BusinessConflictException(Messages.get("media.group_limit_exceeded", maxFilesPerGroup));
        }

        ValidatedImage validated = MediaImageBinaryUtils.validateImageUpload(file);
        String storageKey = group.getTenant().getId() + "/" + groupId + "/" + UUID.randomUUID() + "." + validated.extension();
        MediaImageBinaryUtils.writeMultipartToPath(
                file, MediaImageBinaryUtils.resolveSafeDiskPath(storageRootDir, storageKey));

        boolean shouldBeCover = requestedCover || existingCount == 0;
        if (shouldBeCover && existingCount > 0) {
            mediaRepository.clearCoverForGroup(groupId);
        }

        ResourceGroupMedia saved = mediaRepository.save(ResourceGroupMedia.builder()
                .resourceGroupId(groupId)
                .tenantId(group.getTenant().getId())
                .fileName(validated.sanitizedFileName())
                .contentType(validated.contentType())
                .fileSizeBytes(file.getSize())
                .storageKey(storageKey)
                .storageSource(SOURCE_LOCAL_DISK)
                .caption(MediaImageBinaryUtils.sanitizeCaption(caption))
                .cover(shouldBeCover)
                .displayOrder((int) existingCount)
                .uploadedBy(actor != null ? actor.userId() : null)
                .build());

        auditLogService.record(
                actor != null ? actor.userId() : null,
                actor != null ? actor.primaryRoleCode() : null,
                group.getTenant().getId(),
                "COURT_MEDIA_UPLOADED",
                "RESOURCE_GROUP_MEDIA",
                saved.getId() != null ? saved.getId().toString() : storageKey,
                Map.of(
                        "groupId", groupId.toString(),
                        "storageKey", storageKey,
                        "isCover", shouldBeCover,
                        "fileSizeBytes", file.getSize()
                )
        );

        log.info("Stored real venue photo {} for group {} (tenant={}, size={}B)",
                saved.getId(), groupId, group.getTenant().getId(), file.getSize());
        return toDto(saved);
    }

    @Transactional
    public CourtMediaDto setCoverPhoto(UUID groupId, UUID mediaId, SessionPrincipal actor) {
        ResourceGroupMedia media = getMediaOwnedByGroup(groupId, mediaId);
        mediaRepository.clearCoverForGroup(groupId);
        media.setCover(true);
        ResourceGroupMedia saved = mediaRepository.save(media);

        auditLogService.record(
                actor != null ? actor.userId() : null,
                actor != null ? actor.primaryRoleCode() : null,
                media.getTenantId(),
                "COURT_MEDIA_COVER_CHANGED",
                "RESOURCE_GROUP_MEDIA",
                mediaId.toString(),
                Map.of("groupId", groupId.toString())
        );
        return toDto(saved);
    }

    @Transactional
    public void deleteCourtMedia(UUID groupId, UUID mediaId, SessionPrincipal actor) {
        ResourceGroupMedia media = getMediaOwnedByGroup(groupId, mediaId);
        boolean wasCover = media.isCover();
        String storageKey = media.getStorageKey();
        String storageSource = media.getStorageSource();
        UUID tenantId = media.getTenantId();

        mediaRepository.delete(media);
        mediaRepository.flush();

        if (wasCover) {
            mediaRepository
                    .findByResourceGroupIdOrderByCoverDescDisplayOrderAscCreatedAtAsc(groupId)
                    .stream()
                    .findFirst()
                    .ifPresent(next -> {
                        next.setCover(true);
                        mediaRepository.save(next);
                    });
        }

        if (SOURCE_LOCAL_DISK.equals(storageSource)) {
            Path diskFile = MediaImageBinaryUtils.resolveSafeDiskPath(storageRootDir, storageKey);
            try {
                Files.deleteIfExists(diskFile);
            } catch (IOException ex) {
                log.warn("Could not delete orphaned media file {}: {}", diskFile, ex.getMessage());
            }
        }

        auditLogService.record(
                actor != null ? actor.userId() : null,
                actor != null ? actor.primaryRoleCode() : null,
                tenantId,
                "COURT_MEDIA_DELETED",
                "RESOURCE_GROUP_MEDIA",
                mediaId.toString(),
                Map.of("groupId", groupId.toString(), "storageKey", storageKey)
        );
    }

    @Transactional(readOnly = true)
    public MediaBinaryPayload loadMediaContent(UUID mediaId) {
        ResourceGroupMedia media = mediaRepository.findById(mediaId)
                .orElseThrow(() -> new ResourceNotFoundException("Court media not found: " + mediaId));

        if (!SOURCE_LOCAL_DISK.equals(media.getStorageSource())) {
            throw new ResourceNotFoundException("Media asset is served as a static bundle resource: " + mediaId);
        }

        Path path = MediaImageBinaryUtils.resolveSafeDiskPath(storageRootDir, media.getStorageKey());
        if (!Files.exists(path) || !Files.isReadable(path)) {
            throw new ResourceNotFoundException("Stored image file is missing on disk: " + mediaId);
        }

        try {
            Resource resource = new UrlResource(path.toUri());
            return new MediaBinaryPayload(
                    resource,
                    media.getContentType(),
                    media.getFileName(),
                    media.getFileSizeBytes()
            );
        } catch (MalformedURLException ex) {
            throw new ResourceNotFoundException("Invalid stored image URI: " + mediaId);
        }
    }

    @Transactional(readOnly = true)
    public ResourceGroup requireGroupForMediaMutation(UUID groupId) {
        return resourceGroupRepository.findById(groupId)
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found: " + groupId));
    }

    private ResourceGroupMedia getMediaOwnedByGroup(UUID groupId, UUID mediaId) {
        ResourceGroupMedia media = mediaRepository.findById(mediaId)
                .orElseThrow(() -> new ResourceNotFoundException("Court media not found: " + mediaId));
        if (!media.getResourceGroupId().equals(groupId)) {
            throw new ResourceNotFoundException("Court media " + mediaId + " does not belong to group " + groupId);
        }
        return media;
    }

    public static CourtMediaDto toDto(ResourceGroupMedia media) {
        return MarketplaceAndInventoryBuilder.courtMedia(media, SOURCE_STATIC_ASSET);
    }
}
