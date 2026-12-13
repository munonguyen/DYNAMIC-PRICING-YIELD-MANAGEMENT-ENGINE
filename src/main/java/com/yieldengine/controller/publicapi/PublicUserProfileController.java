package com.yieldengine.controller.publicapi;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.yieldengine.record.profile.*;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.AuthContext;
import com.yieldengine.service.CommunityChatService;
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
    private final CommunityChatService chat;

    // The relationship belongs to the viewer, never to the underlying public or personal profile.
    public record ViewedProfile(@JsonUnwrapped PublicUserProfile profile,
            @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean isFollowing) {}

    @GetMapping public ResponseEntity<ViewedProfile> profile(@PathVariable UUID userId){
        var viewer=AuthContext.current().map(SessionPrincipal::userId).orElse(null);
        var profile = profiles.getPublic(userId);
        boolean following = viewer != null && !viewer.equals(userId) && chat.isFollowing(viewer, userId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new ViewedProfile(profile, following));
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
