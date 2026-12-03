package com.yieldengine.controller.customer;
import com.yieldengine.record.profile.*;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.UserProfileMediaService;
import com.yieldengine.service.UserSocialProfileService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
@RestController @RequestMapping("/api/v1/account/social-profile") @RequiredArgsConstructor
public class UserSocialProfileController {
    private final UserSocialProfileService profiles;
    private final UserProfileMediaService media;
    private final RbacGuard rbac;
    @GetMapping public ResponseEntity<PersonalUserProfile> own(){
        return result(profiles.getPersonal(rbac.requireAuthenticated().userId()));
    }
    @PatchMapping public ResponseEntity<PersonalUserProfile> update(@Valid @RequestBody UpdateSocialProfileRequest request){
        return result(profiles.update(rbac.requireAuthenticated().userId(),request));
    }
    @PostMapping(value="/media/{kind}",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<PersonalUserProfile> upload(@PathVariable String kind,@RequestParam("file") MultipartFile file){
        var owner=rbac.requireAuthenticated().userId();media.upload(owner,kind,file);return result(profiles.getPersonal(owner));
    }
    @DeleteMapping("/media/{kind}") public ResponseEntity<PersonalUserProfile> remove(@PathVariable String kind){
        var owner=rbac.requireAuthenticated().userId();media.remove(owner,kind);return result(profiles.getPersonal(owner));
    }
    private ResponseEntity<PersonalUserProfile> result(PersonalUserProfile profile){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(profile);}
}
