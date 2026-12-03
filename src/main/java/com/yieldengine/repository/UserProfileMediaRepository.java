package com.yieldengine.repository;
import com.yieldengine.entity.UserProfileMedia;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
public interface UserProfileMediaRepository extends JpaRepository<UserProfileMedia,UUID> {
    List<UserProfileMedia> findByUserId(UUID userId);
    Optional<UserProfileMedia> findByUserIdAndKind(UUID userId,String kind);
}
