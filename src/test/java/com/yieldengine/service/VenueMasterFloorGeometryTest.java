package com.yieldengine.service;

import com.yieldengine.validate.VenueFloorGeometry;
import com.yieldengine.validate.VenueFloorGeometry.Rectangle;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class VenueMasterFloorGeometryTest {
    @Test
    void rotatedCornersMustFitInsideTheVenue() {
        assertTrue(VenueFloorGeometry.inside(new Rectangle(900, 900, 600, 1300, 37), 3000, 3000));
        assertFalse(VenueFloorGeometry.inside(new Rectangle(0, 0, 600, 1300, 37), 3000, 3000));
        assertTrue(VenueFloorGeometry.inside(new Rectangle(-200, 200, 800, 400, 90), 1000, 1000));
    }

    @Test
    void diagonalCourtsMayHaveIntersectingBoundingBoxesWithoutTouching() {
        var first = new Rectangle(300, 300, 200, 1000, 45);
        var parallel = new Rectangle(600, 300, 200, 1000, 45);
        var crossing = new Rectangle(600, 300, 200, 1000, -45);
        assertFalse(VenueFloorGeometry.overlaps(first, parallel));
        assertTrue(VenueFloorGeometry.overlaps(first, crossing));
        assertFalse(VenueFloorGeometry.overlaps(new Rectangle(0, 0, 400, 400, 0),
                new Rectangle(400, 0, 400, 400, 0)));
    }

    @Test
    void courtCannotObstructAnAccessPathOrUseAnotherVenuesInventory() {
        var group = UUID.randomUUID();
        var unit = new VenueMasterFloorService.Unit(UUID.randomUUID(), group, "PKL-01", "Khu A",
                "PICKLEBALL", "Pickleball", true);
        var court = new VenueMasterFloorService.Placement(unit.id(), "Sân A", 900, 900, 600, 1300, 37);
        var corridor = new VenueMasterFloorService.Landmark(UUID.randomUUID(), VenueMasterFloorService.LandmarkType.CORRIDOR,
                "Lối đi", 1050, 1200, 200, 500);
        var plan = new VenueMasterFloorService.Plan("Mặt bằng", 3000, 3000, List.of(court), List.of(corridor));

        assertTrue(assertThrows(IllegalArgumentException.class, () -> VenueMasterFloorService.validate(plan, Map.of()))
                .getMessage().contains("không thuộc cơ sở"));
        assertTrue(assertThrows(IllegalArgumentException.class, () -> VenueMasterFloorService.validate(plan, Map.of(unit.id(), unit)))
                .getMessage().contains("Lối đi"));
    }
}
