package com.yieldengine.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("CourtFloorPlanService: Validation for Venue Model, Landmarks & Per-Court Metadata")
class CourtFloorPlanValidationTest {

    @Test
    void validatesLandmarksWithinFloorBoundsAndNormalizesVenueModel() {
        UUID u1 = UUID.randomUUID();
        UUID u2 = UUID.randomUUID();
        var units = List.of(
                new CourtFloorPlanService.PhysicalCourt(u1, "SAN_01"),
                new CourtFloorPlanService.PhysicalCourt(u2, "SAN_02")
        );
        var placements = List.of(
                new CourtFloorPlanService.CourtPlacement(
                        u1, "Sân 01 · VIP", 100, 300, 700, 1200,
                        "Khu VIP Mặt tiền", "Acrylic 7 lớp", List.of("Mái che", "Đèn LED 500W"), "Gần quầy lễ tân",
                        "pickleball_vip", "vip"
                ),
                new CourtFloorPlanService.CourtPlacement(
                        u2, "Sân 02", 900, 300, 700, 1200,
                        "Khu B", "Acrylic 7 lớp", List.of("Mái che"), null
                )
        );
        var landmarks = List.of(
                new CourtFloorPlanService.FloorLandmark("lm-1", "RECEPTION", "Quầy Lễ Tân & Soát QR", 100, 20, 600, 220),
                new CourtFloorPlanService.FloorLandmark("lm-2", "OBSTACLE", "Cột bê tông góc", 1600, 1400, 180, 180)
        );
        var model = new CourtFloorPlanService.VenueModelSpec(
                "COVERED_DOME", "Acrylic 7 lớp", "LED chống chói 500W", "11.5",
                List.of("Mái che toàn khu", "Phòng thay đồ", "Bãi đỗ ô tô"), "Tổ hợp thi đấu đạt chuẩn giải phong trào."
        );
        var draft = new CourtFloorPlanService.Draft(
                1800, 1700, 0, placements, "PARALLEL_FACING", model, landmarks
        );

        assertEquals("PICKLEBALL_VIP", placements.get(0).normalized().courtType());
        assertEquals("VIP", placements.get(0).normalized().tier());
        assertDoesNotThrow(() -> {
            CourtFloorPlanService.validatePlacements(draft, placements, units);
            CourtFloorPlanService.validateLandmarks(draft, landmarks);
        });

        var outOfBounds = List.of(
                new CourtFloorPlanService.FloorLandmark("lm-bad", "PARKING", "Bãi xe", 1500, 100, 500, 300)
        );
        assertThrows(IllegalArgumentException.class,
                () -> CourtFloorPlanService.validateLandmarks(draft, outOfBounds));
    }

    @Test
    void validates360DegreeRotatedCourtBoundsAndSatCollisions() {
        UUID u1 = UUID.randomUUID();
        UUID u2 = UUID.randomUUID();
        var units = List.of(
                new CourtFloorPlanService.PhysicalCourt(u1, "SAN_01"),
                new CourtFloorPlanService.PhysicalCourt(u2, "SAN_02")
        );
        var validRotated = List.of(
                new CourtFloorPlanService.CourtPlacement(
                        u1, "Sân 01 · Chéo 45°", 350, 350, 700, 1200,
                        null, null, null, null, "PICKLEBALL_STD", "STANDARD", 45
                ),
                new CourtFloorPlanService.CourtPlacement(
                        u2, "Sân 02 · Chéo 315°", 1850, 350, 700, 1200,
                        null, null, null, null, "PICKLEBALL_STD", "STANDARD", -45
                )
        );
        assertEquals(315, validRotated.get(1).normalized().effectiveRotationDeg());
        var spaciousDraft = new CourtFloorPlanService.Draft(3000, 2000, 0, validRotated, "PARALLEL_FACING", null, List.of());
        assertDoesNotThrow(() -> CourtFloorPlanService.validatePlacements(spaciousDraft, validRotated, units));

        // Rotating 45° near top edge pushes rotated corner outside [0..lengthCm]
        var edgeRotated = List.of(
                new CourtFloorPlanService.CourtPlacement(
                        u1, "Sân 01 · Sát mép", 350, 20, 700, 1200,
                        null, null, null, null, "PICKLEBALL_STD", "STANDARD", 45
                ),
                validRotated.get(1)
        );
        assertThrows(IllegalArgumentException.class,
                () -> CourtFloorPlanService.validatePlacements(spaciousDraft, edgeRotated, units));
    }
}

