package com.yieldengine.repository;

import com.yieldengine.entity.MeteredRentalSessionEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface MeteredRentalSessionEventRepository extends JpaRepository<MeteredRentalSessionEvent, UUID> {
    Optional<MeteredRentalSessionEvent> findBySessionIdAndEventType(UUID sessionId, String eventType);
}
