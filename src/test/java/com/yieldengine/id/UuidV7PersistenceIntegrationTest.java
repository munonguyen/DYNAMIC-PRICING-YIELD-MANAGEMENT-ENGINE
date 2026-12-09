package com.yieldengine.id;

import com.yieldengine.entity.Tenant;
import com.yieldengine.entity.User;
import com.yieldengine.entity.UserProfileMedia;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashSet;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class UuidV7PersistenceIntegrationTest {
    @Autowired EntityManager entities;
    @Autowired JdbcTemplate jdbc;

    @Test
    void jpaGeneratesV7ForInheritedAndDirectIdentifiersWithWorkingForeignKeys() {
        User user = newUser();
        Tenant tenant = Tenant.builder().code("uuid-v7-" + UuidV7.next()).name("UUID fixture").build();
        entities.persist(tenant);
        UserProfileMedia media = UserProfileMedia.builder().userId(user.getId()).kind("AVATAR")
                .revision(UUID.randomUUID()).storageKey("uuid-v7-fixture/avatar.jpg")
                .contentType("image/jpeg").fileSizeBytes(10).width(1).height(1).updatedAt(Instant.now()).build();
        entities.persist(media);
        entities.flush();
        assertEquals(7, user.getId().version());
        assertEquals(7, tenant.getId().version());
        assertEquals(7, media.getId().version());
        entities.clear();
        assertEquals(user.getId(), entities.find(UserProfileMedia.class, media.getId()).getUserId());
        assertNotNull(entities.find(User.class, user.getId()));
    }

    @Test
    void postgresGeneratorProducesRfcV7AndUniqueIdsInOneStatement() {
        long before = Instant.now().toEpochMilli();
        var ids = jdbc.queryForList("SELECT arenapulse_uuid_v7() FROM generate_series(1, 2000)", UUID.class);
        long after = Instant.now().toEpochMilli();
        assertEquals(2_000, new HashSet<>(ids).size());
        for (UUID id : ids) {
            assertEquals(7, id.version());
            assertEquals(2, id.variant());
            long milliseconds = id.getMostSignificantBits() >>> 16;
            assertTrue(milliseconds >= before && milliseconds <= after);
        }
    }

    @Test
    void nativeDefaultUsesV7AndLegacyV4KeysRemainReadableAndUpdatable() {
        User user = newUser();
        entities.flush();
        UUID mediaId = jdbc.queryForObject("""
                INSERT INTO user_profile_media(user_id,kind,revision,storage_key,content_type,file_size_bytes,width,height)
                VALUES (?,'COVER',?,'uuid-v7-fixture/cover.jpg','image/jpeg',10,1,1) RETURNING id
                """, UUID.class, user.getId(), UUID.randomUUID());
        assertNotNull(mediaId);
        assertEquals(7, mediaId.version());
        UUID legacy = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO users(id,username,email,password_hash,first_name,last_name)
                VALUES (?,?,?,'fixture-only','Legacy','User')
                """, legacy, "legacy-" + legacy, legacy + "@example.test");
        User existing = entities.find(User.class, legacy);
        existing.setFirstName("Updated");
        entities.flush();
        entities.clear();
        assertEquals(legacy, entities.find(User.class, legacy).getId());
        assertEquals("Updated", entities.find(User.class, legacy).getFirstName());
        assertEquals(4, legacy.version());
    }

    private User newUser() {
        String name = "uuid-v7-" + UuidV7.next();
        User user = User.builder().username(name).email(name + "@example.test").passwordHash("fixture-only")
                .firstName("UUID").lastName("Fixture").build();
        entities.persist(user);
        return user;
    }
}
