package com.yieldengine.service;
import com.yieldengine.entity.UserProfileMedia;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.repository.UserProfileMediaRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.utils.CommunityRateLimiter;
import com.yieldengine.utils.ProfileImageProcessor;
import com.yieldengine.utils.SingleFlightReadCache;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import java.io.IOException;
import java.nio.file.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Slf4j @Service
public class UserProfileMediaService {
    private final UserRepository users;
    private final UserProfileMediaRepository media;
    private final CommunityRateLimiter rateLimiter;
    private final SingleFlightReadCache cache;
    private final Path root;
    public UserProfileMediaService(UserRepository users,UserProfileMediaRepository media,CommunityRateLimiter rateLimiter,
            SingleFlightReadCache cache,@Value("${storage.profile.base-dir:${PROFILE_MEDIA_BASE_DIR:./data/uploads/profiles}}") String directory) {
        this.users=users;this.media=media;this.rateLimiter=rateLimiter;this.cache=cache;
        this.root=Path.of(directory).toAbsolutePath().normalize();
    }
    public static String kind(String raw) {
        if (!Set.of("AVATAR","COVER").contains(raw)) throw new IllegalArgumentException(Messages.get("social_profile.bad_media_kind"));
        return raw;
    }
    public static String url(UUID user,String kind,UUID revision) {
        return "/api/v1/community/profiles/"+user+"/media/"+kind+"/"+revision;
    }
    @Transactional(readOnly=true)
    public Map<String,String> urls(UUID user) {
        Map<String,String> result=new HashMap<>();
        for(var row:media.findByUserId(user)) result.put(row.getKind(),url(user,row.getKind(),row.getRevision()));
        return result;
    }
    @Transactional
    public void upload(UUID owner,String rawKind,MultipartFile file) {
        String kind=kind(rawKind);
        rateLimiter.checkAllowed(owner,"profile_media",12,Duration.ofMinutes(15));
        var image=ProfileImageProcessor.normalize(file,kind);
        users.lockForContactVerification(owner).filter(u->u.isActive()).orElseThrow(UserProfileMediaService::missing);
        var row=media.findByUserIdAndKind(owner,kind).orElseGet(()->UserProfileMedia.builder().userId(owner).kind(kind).build());
        String previous=row.getStorageKey();UUID revision=UUID.randomUUID();String key=owner+"/"+revision+".jpg";
        Path destination=path(key);
        try { Files.createDirectories(destination.getParent());Files.write(destination,image.bytes(),StandardOpenOption.CREATE_NEW); }
        catch(IOException e) { delete(key);throw new IllegalStateException(Messages.get("social_profile.upload_failed"),e); }
        registerCleanup(key,previous);
        row.setRevision(revision);row.setStorageKey(key);row.setContentType("image/jpeg");row.setFileSizeBytes(image.bytes().length);
        row.setWidth(image.width());row.setHeight(image.height());row.setUpdatedAt(Instant.now());media.saveAndFlush(row);
        invalidateFeedAfterCommit();
    }
    @Transactional
    public void remove(UUID owner,String rawKind) {
        String kind=kind(rawKind);
        users.lockForContactVerification(owner).filter(u->u.isActive()).orElseThrow(UserProfileMediaService::missing);
        media.findByUserIdAndKind(owner,kind).ifPresent(row->{
            String previous=row.getStorageKey();media.delete(row);media.flush();registerCleanup(null,previous);
        });
        invalidateFeedAfterCommit();
    }
    @Transactional(readOnly=true)
    public Resource read(UUID user,String rawKind,UUID revision) {
        String kind=kind(rawKind);
        users.findById(user).filter(u->u.isActive()).orElseThrow(UserProfileMediaService::missing);
        var row=media.findByUserIdAndKind(user,kind).filter(m->revision.equals(m.getRevision())).orElseThrow(UserProfileMediaService::missing);
        Path file=path(row.getStorageKey());
        if(!Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS))throw missing();
        try { return new UrlResource(file.toUri()); } catch(IOException e) { throw missing(); }
    }
    public void invalidateFeedAfterCommit() {
        if(!TransactionSynchronizationManager.isSynchronizationActive())throw new IllegalStateException("Profile changes require a transaction");
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization(){
            @Override public void afterCommit(){cache.evictByPrefix(CommunityHubService.CACHE_FEED_PREFIX);}
        });
    }
    private Path path(String key) {
        Path file=root.resolve(key).normalize();if(!file.startsWith(root))throw missing();return file;
    }
    private void registerCleanup(String created,String previous) {
        if(!TransactionSynchronizationManager.isSynchronizationActive())throw new IllegalStateException("Profile media changes require a transaction");
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization(){
            @Override public void afterCompletion(int status){
                if(status==STATUS_COMMITTED)delete(previous);else delete(created);
            }
        });
    }
    private void delete(String key){
        if(key==null)return;
        try{Files.deleteIfExists(path(key));}catch(IOException e){log.warn("Could not remove superseded profile media");}
    }
    private static ResourceNotFoundException missing(){return new ResourceNotFoundException(Messages.get("social_profile.user_not_found"));}
}
