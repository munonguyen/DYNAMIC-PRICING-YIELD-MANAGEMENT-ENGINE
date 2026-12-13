package com.yieldengine.service;
import com.yieldengine.entity.User;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.profile.*;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.CommunityChatRepository;
import com.yieldengine.repository.custom.CommunityHubRepositoryCustom;
import lombok.experimental.FieldDefaults;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;

@Service
@FieldDefaults(level = lombok.AccessLevel.PRIVATE, makeFinal = true)
public class UserSocialProfileService {
    UserRepository users;
    UserProfileMediaService media;
    CommunityHubRepositoryCustom posts;
    CommunityChatRepository communityChat;

    @Autowired
    public UserSocialProfileService(UserRepository users, UserProfileMediaService media,
            CommunityHubRepositoryCustom posts, CommunityChatRepository communityChat) {
        this.users = users;
        this.media = media;
        this.posts = posts;
        this.communityChat = communityChat;
    }

    /** Backward-compatible constructor for isolated profile unit tests. */
    public UserSocialProfileService(UserRepository users, UserProfileMediaService media,
            CommunityHubRepositoryCustom posts) {
        this(users, media, posts, null);
    }

    @Transactional(readOnly=true)
    public PublicUserProfile getPublic(UUID id){return getPublic(id,null);}
    @Transactional(readOnly=true)
    public PublicUserProfile getPublic(UUID id, UUID viewerId){return publicView(active(id,false),viewerId);}
    @Transactional(readOnly=true)
    public PersonalUserProfile getPersonal(UUID owner){return personalView(active(owner,false));}
    @Transactional
    public PersonalUserProfile update(UUID owner,UpdateSocialProfileRequest request){
        User user=active(owner,true);
        String first=clean(request.firstName(),80,false),last=clean(request.lastName(),80,false);
        if(first==null || last==null)throw new IllegalArgumentException(Messages.get("social_profile.invalid_name"));
        String website=clean(request.website(),255,false);
        if(website!=null){
            try{URI uri=URI.create(website);if(!("http".equalsIgnoreCase(uri.getScheme())||"https".equalsIgnoreCase(uri.getScheme()))||uri.getHost()==null||uri.getUserInfo()!=null)throw new IllegalArgumentException();}
            catch(IllegalArgumentException e){throw new IllegalArgumentException(Messages.get("social_profile.invalid_website"));}
        }
        var sports=request.favoriteSports()==null?List.<String>of():request.favoriteSports();
        if(sports.size()>8 || sports.stream().anyMatch(code->code==null || !code.matches("[A-Z_]{2,30}")))
            throw new IllegalArgumentException(Messages.get("social_profile.invalid_sports"));
        LocalDate birthday=request.dateOfBirth();
        if(birthday!=null && (birthday.isBefore(LocalDate.of(1900,1,1)) || !birthday.isBefore(LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")))))
            throw new IllegalArgumentException(Messages.get("social_profile.invalid_birthday"));
        String gender=request.gender();
        if(gender!=null && !Set.of("MALE","FEMALE","OTHER","PREFER_NOT_TO_SAY").contains(gender))
            throw new IllegalArgumentException(Messages.get("social_profile.invalid_gender"));
        user.setFirstName(first);user.setLastName(last);user.setBio(clean(request.bio(),300,true));
        user.setCity(clean(request.city(),80,false));user.setHometown(clean(request.hometown(),80,false));
        user.setWebsite(website);user.setFavoriteSports(List.copyOf(new LinkedHashSet<>(sports)));
        user.setDateOfBirth(birthday);user.setGender(gender);
        user.markInfoUpdated(owner, Instant.now());
        // This flow deliberately never mutates email, phone, password or their verification proof.
        users.saveAndFlush(user);media.invalidateFeedAfterCommit();
        return personalView(user);
    }
    @Transactional(readOnly=true)
    public ProfilePostsPage timeline(UUID author,UUID viewer,String cursor,int requestedLimit){
        active(author,false);boolean owner=author.equals(viewer);int limit=Math.max(1,Math.min(30,requestedLimit));
        Instant time=null;UUID id=null;
        if(cursor!=null && !cursor.isBlank()){
            try{
                if(cursor.length()>180)throw new IllegalArgumentException();
                String[] parts=new String(Base64.getUrlDecoder().decode(cursor),StandardCharsets.UTF_8).split("\\|",-1);
                if(parts.length!=2)throw new IllegalArgumentException();time=Instant.parse(parts[0]);id=UUID.fromString(parts[1]);
            }catch(RuntimeException e){throw new IllegalArgumentException(Messages.get("social_profile.invalid_cursor"));}
        }
        var fetched=posts.findProfilePosts(author,owner,time,id,limit+1);
        boolean more=fetched.size()>limit;var page=fetched.stream().limit(limit).toList();
        String next=null;
        if(more && !page.isEmpty()){
            var last=page.get(page.size()-1);String value=last.createdAt()+"|"+last.id();
            next=Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8));
        }
        if(!owner)page=page.stream().map(post->post.toBuilder().moderationNote(null).riskFlags(List.of()).riskScore(0).reportCount(0).build()).toList();
        return new ProfilePostsPage(page,next,posts.countProfilePosts(author,owner));
    }
    private User active(UUID id,boolean lock){
        var found=lock?users.lockForContactVerification(id):users.findById(id);
        return found.filter(User::isActive).orElseThrow(()->new ResourceNotFoundException(Messages.get("social_profile.user_not_found")));
    }
    private PublicUserProfile publicView(User user) { return publicView(user, null); }
    private PublicUserProfile publicView(User user, UUID viewerId) {
        Map<String, String> images = media.urls(user.getId());
        return PublicUserProfile.builder()
                .id(user.getId())
                .username(publicHandle(user))
                .fullName(name(user))
                .avatarUrl(images.get("AVATAR"))
                .coverUrl(images.get("COVER"))
                .bio(user.getBio())
                .city(user.getCity())
                .hometown(user.getHometown())
                .website(user.getWebsite())
                .favoriteSports(user.getFavoriteSports() == null ? List.of() : List.copyOf(user.getFavoriteSports()))
                .joinedAt(user.getCreatedAt())
                .publishedPostCount(posts.countProfilePosts(user.getId(), false))
                .isFollowing(viewerId != null && !viewerId.equals(user.getId())
                        && communityChat.isFollowing(viewerId, user.getId()))
                .build();
    }
    private PersonalUserProfile personalView(User user) {
        var value = publicView(user);
        return PersonalUserProfile.builder()
                .id(value.id())
                .username(value.username())
                .fullName(value.fullName())
                .avatarUrl(value.avatarUrl())
                .coverUrl(value.coverUrl())
                .bio(value.bio())
                .city(value.city())
                .hometown(value.hometown())
                .website(value.website())
                .favoriteSports(value.favoriteSports())
                .joinedAt(value.joinedAt())
                .profileUpdatedAt(user.getProfileUpdatedAt())
                .publishedPostCount(value.publishedPostCount())
                .firstName(user.getFirstName())
                .lastName(user.getLastName())
                .dateOfBirth(user.getDateOfBirth())
                .gender(user.getGender())
                .build();
    }
    // Legacy login identifiers can be emails or phone numbers. Never publish those as handles.
    private String publicHandle(User user){
        String value=user.getUsername();
        if(value!=null && value.matches("[A-Za-z0-9_.-]{3,40}") && !value.matches("[0-9.\\-]{7,40}"))return value;
        return "player-"+user.getId().toString().substring(0,8);
    }
    private String name(User user){String name=(user.getFirstName()+" "+user.getLastName()).strip();return name.isEmpty()?publicHandle(user):name;}
    private String clean(String raw,int max,boolean multiline){
        if(raw==null || raw.isBlank())return null;String value=raw.strip();
        if(value.length()>max || value.codePoints().anyMatch(c->Character.isISOControl(c)&&(!multiline || (c!='\n'&&c!='\r'&&c!='\t'))))
            throw new IllegalArgumentException(Messages.get("social_profile.invalid_text"));return value;
    }
}
