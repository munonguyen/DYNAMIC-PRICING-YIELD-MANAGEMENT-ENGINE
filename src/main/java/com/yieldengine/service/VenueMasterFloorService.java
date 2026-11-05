package com.yieldengine.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.validate.VenueFloorGeometry;
import com.yieldengine.validate.VenueFloorGeometry.Rectangle;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class VenueMasterFloorService {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Editor loadEditor(UUID tenantId) {
        var units = loadUnits(tenantId);
        return new Editor(toLayout(loadStored(tenantId), units, false), units);
    }

    public InternalViews loadInternal(UUID tenantId) {
        Stored stored = loadStored(tenantId);
        if (stored == null) return new InternalViews(null, null);
        var units = loadUnits(tenantId);
        return new InternalViews(toLayout(stored, units, false), toLayout(stored, units, true));
    }

    public Layout loadPublic(UUID tenantId, UUID groupId) {
        Stored stored = loadStored(tenantId);
        if (stored == null || stored.publishedPlan() == null) return null;
        var layout = toLayout(stored, loadUnits(tenantId), true);
        return layout.courts().stream().anyMatch(court -> court.unit().groupId().equals(groupId)) ? layout : null;
    }

    @Transactional
    public Layout save(UUID tenantId, Save request) {
        if (jdbc.query("SELECT id FROM tenants WHERE id = ? FOR UPDATE",
                (rs, row) -> rs.getObject(1, UUID.class), tenantId).isEmpty()) {
            throw new ResourceNotFoundException("Không tìm thấy cơ sở.");
        }
        Stored current = loadStored(tenantId);
        int version = current == null ? 0 : current.version();
        if (request.version() != version) {
            throw new BusinessConflictException("VENUE_FLOOR_VERSION_CONFLICT",
                    "Sơ đồ đã được cập nhật ở nơi khác. Hãy tải lại phiên bản mới.");
        }

        var units = loadUnits(tenantId);
        var inventory = byId(units);
        Plan draft = request.plan().normalized();
        validate(draft, inventory);
        boolean publish = request.action() == Action.PUBLISH;
        if (publish && draft.placements().stream().noneMatch(placement -> inventory.get(placement.unitId()).publicVisible())) {
            throw new IllegalArgumentException("Hãy bố trí ít nhất một sân thuộc cụm đang mở cho khách trước khi công bố.");
        }

        int nextVersion = version + 1;
        Plan publishedPlan = publish ? draft : current == null || request.action() == Action.UNPUBLISH
                ? null : current.publishedPlan();
        Integer publishedVersion = publish ? Integer.valueOf(nextVersion) : publishedPlan == null ? null : current.publishedVersion();
        jdbc.update("""
                INSERT INTO venue_master_floor_plans (tenant_id, version, draft, published_plan, published_version)
                VALUES (?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?)
                ON CONFLICT (tenant_id) DO UPDATE SET version = EXCLUDED.version, draft = EXCLUDED.draft,
                    published_plan = EXCLUDED.published_plan, published_version = EXCLUDED.published_version,
                    updated_at = now()
                """, tenantId, nextVersion, encode(draft), encode(publishedPlan), publishedVersion);
        return toLayout(new Stored(nextVersion, draft, publishedPlan, publishedVersion), units, false);
    }

    static void validate(Plan plan, Map<UUID, Unit> units) {
        var courts = new HashSet<UUID>();
        var landmarkIds = new HashSet<UUID>();
        for (var landmark : plan.landmarks()) {
            if (!landmarkIds.add(landmark.id())) throw new IllegalArgumentException("Mốc mặt bằng bị trùng.");
            checkBounds(plan, landmark.rectangle(), landmark.label());
        }
        for (int index = 0; index < plan.placements().size(); index++) {
            var court = plan.placements().get(index);
            if (!courts.add(court.unitId()) || !units.containsKey(court.unitId())) {
                throw new IllegalArgumentException("Sân bị trùng hoặc không thuộc cơ sở đang quản lý.");
            }
            Rectangle rectangle = court.rectangle();
            checkBounds(plan, rectangle, court.label());
            for (int otherIndex = 0; otherIndex < index; otherIndex++) {
                var other = plan.placements().get(otherIndex);
                checkOverlap(rectangle, court.label(), other.rectangle(), other.label());
            }
            for (var landmark : plan.landmarks()) {
                checkOverlap(rectangle, court.label(), landmark.rectangle(), landmark.label());
            }
        }
    }

    private static void checkBounds(Plan plan, Rectangle rectangle, String label) {
        if (!VenueFloorGeometry.inside(rectangle, plan.widthCm(), plan.lengthCm())) {
            throw new IllegalArgumentException(label + " vượt ranh giới mặt bằng.");
        }
    }

    private static void checkOverlap(Rectangle rectangle, String label, Rectangle other, String otherLabel) {
        if (VenueFloorGeometry.overlaps(rectangle, other)) {
            throw new IllegalArgumentException(label + " chồng lên " + otherLabel + ".");
        }
    }

    private static Map<UUID, Unit> byId(List<Unit> units) {
        return units.stream().collect(Collectors.toMap(Unit::id, Function.identity()));
    }

    private static Layout toLayout(Stored stored, List<Unit> units, boolean publicOnly) {
        if (stored == null) return null;
        Plan plan = publicOnly ? stored.publishedPlan() : stored.draft();
        if (plan == null) return null;
        Map<UUID, Unit> index = byId(units);
        var courts = plan.placements().stream()
                .filter(placement -> index.containsKey(placement.unitId()))
                .map(placement -> new Court(placement, index.get(placement.unitId())))
                .filter(court -> !publicOnly || court.unit().publicVisible())
                .toList();
        int version = publicOnly ? stored.publishedVersion() : stored.version();
        return new Layout(plan.title(), plan.widthCm(), plan.lengthCm(), version, stored.publishedVersion(),
                courts, plan.landmarks());
    }

    private List<Unit> loadUnits(UUID tenantId) {
        return jdbc.query("""
                SELECT u.id, u.group_id, u.unit_number, g.name AS group_name,
                    COALESCE(s.code, '') AS sport_code, COALESCE(s.name, '') AS sport_name,
                    g.publish_status = 'PUBLISHED' AND t.status = 'ACTIVE' AS public_visible
                FROM units u
                JOIN resource_groups g ON g.id = u.group_id AND g.tenant_id = u.tenant_id
                JOIN tenants t ON t.id = g.tenant_id
                LEFT JOIN sport_types s ON s.id = g.sport_type_id
                WHERE u.tenant_id = ? AND u.status <> 'RETIRED' AND g.status = 'ACTIVE' AND g.deleted_at IS NULL
                ORDER BY s.name, g.name, u.unit_number, u.id
                """, (rs, row) -> new Unit(rs.getObject("id", UUID.class), rs.getObject("group_id", UUID.class),
                rs.getString("unit_number"), rs.getString("group_name"), rs.getString("sport_code"),
                rs.getString("sport_name"), rs.getBoolean("public_visible")), tenantId);
    }

    private Stored loadStored(UUID tenantId) {
        return jdbc.query("""
                SELECT version, draft, published_plan, published_version
                FROM venue_master_floor_plans WHERE tenant_id = ?
                """, (rs, row) -> new Stored(rs.getInt("version"), decode(rs.getString("draft")),
                decode(rs.getString("published_plan")), rs.getObject("published_version", Integer.class)), tenantId)
                .stream().findFirst().orElse(null);
    }

    private Plan decode(String payload) {
        if (payload == null) return null;
        try {
            return json.readValue(payload, Plan.class);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Không đọc được sơ đồ tổng đã lưu.", ex);
        }
    }

    private String encode(Plan plan) {
        if (plan == null) return null;
        try {
            return json.writeValueAsString(plan);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Không ghi được sơ đồ tổng.", ex);
        }
    }

    public enum Action { DRAFT, PUBLISH, UNPUBLISH }
    public enum LandmarkType { ENTRANCE, RECEPTION, CORRIDOR, OBSTACLE }

    private record Stored(int version, Plan draft, Plan publishedPlan, Integer publishedVersion) {}
    public record Unit(UUID id, UUID groupId, String unitNumber, String groupName, String sportCode,
                       String sportName, boolean publicVisible) {}
    public record Court(Placement placement, Unit unit) {}
    public record Editor(Layout layout, List<Unit> units) {}
    public record InternalViews(Layout draft, Layout published) {}
    public record Layout(String title, int widthCm, int lengthCm, int version, Integer publishedVersion,
                         List<Court> courts, List<Landmark> landmarks) {}

    public record Save(@NotNull @Min(0) Integer version, @NotNull Action action, @Valid @NotNull Plan plan) {}

    public record Plan(@NotBlank @Size(max = 80) String title,
                       @NotNull @Min(500) @Max(50000) Integer widthCm,
                       @NotNull @Min(500) @Max(50000) Integer lengthCm,
                       @NotNull @Size(max = 160) List<@NotNull @Valid Placement> placements,
                       @NotNull @Size(max = 60) List<@NotNull @Valid Landmark> landmarks) {
        Plan normalized() {
            return new Plan(title.strip(), widthCm, lengthCm, placements.stream().map(Placement::normalized).toList(),
                    landmarks.stream().map(Landmark::normalized).toList());
        }
    }

    public record Placement(@NotNull UUID unitId, @NotBlank @Size(max = 48) String label,
                            @NotNull @Min(-50000) @Max(50000) Integer xCm,
                            @NotNull @Min(-50000) @Max(50000) Integer yCm,
                            @NotNull @Min(100) @Max(50000) Integer widthCm,
                            @NotNull @Min(100) @Max(50000) Integer lengthCm,
                            @NotNull @Min(-180) @Max(180) Integer rotationDeg) {
        Rectangle rectangle() {
            return new Rectangle(xCm, yCm, widthCm, lengthCm, rotationDeg);
        }

        Placement normalized() {
            return new Placement(unitId, label.strip(), xCm, yCm, widthCm, lengthCm, rotationDeg);
        }
    }

    public record Landmark(@NotNull UUID id, @NotNull LandmarkType type, @NotBlank @Size(max = 48) String label,
                           @NotNull @Min(0) @Max(50000) Integer xCm,
                           @NotNull @Min(0) @Max(50000) Integer yCm,
                           @NotNull @Min(25) @Max(50000) Integer widthCm,
                           @NotNull @Min(25) @Max(50000) Integer lengthCm) {
        Rectangle rectangle() {
            return new Rectangle(xCm, yCm, widthCm, lengthCm, 0);
        }

        Landmark normalized() {
            return new Landmark(id, type, label.strip(), xCm, yCm, widthCm, lengthCm);
        }
    }
}
