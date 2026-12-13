package com.yieldengine.controller.publicapi;
import com.yieldengine.record.profile.*;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.AuthContext;
import com.yieldengine.service.UserProfileMediaService;
import com.yieldengine.service.UserSocialProfileService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import java.time.Duration;
import java.util.UUID;
@RestController @RequestMapping("/api/v1/community/profiles/{userId}") @RequiredArgsConstructor
public class PublicUserProfileController {
    private final UserSocialProfileService profiles;
    private final UserProfileMediaService media;
    @GetMapping public ResponseEntity<PublicUserProfile> profile(@PathVariable UUID userId){
        var viewer=AuthContext.current().map(SessionPrincipal::userId).orElse(null);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(profiles.getPublic(userId,viewer));
    }
    @GetMapping("/posts") public ResponseEntity<ProfilePostsPage> posts(@PathVariable UUID userId,
            @RequestParam(required=false) String cursor,@RequestParam(defaultValue="15") int limit){
        var viewer=AuthContext.current().map(SessionPrincipal::userId).orElse(null);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(profiles.timeline(userId,viewer,cursor,limit));
    }
    @GetMapping("/media/{kind}/{revision}") public ResponseEntity<Resource> image(@PathVariable UUID userId,@PathVariable String kind,@PathVariable UUID revision){
        return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG).header("X-Content-Type-Options","nosniff")
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .body(media.read(userId,kind,revision));
    }
}
