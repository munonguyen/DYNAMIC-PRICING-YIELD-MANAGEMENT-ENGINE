package com.yieldengine.validate;

import com.yieldengine.exception.ErrorCode;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.service.CourtFloorPlanService;
import org.springframework.stereotype.Component;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * Validator for Court Floor Plan dimensions, unit coverage, overlaps, and facility landmarks.
 */
@Component
public class CourtFloorPlanValidator {

    public void validateDraft(
            CourtFloorPlanService.Draft draft,
            int expectedVersion,
            List<CourtFloorPlanService.CourtPlacement> placements,
            List<CourtFloorPlanService.FloorLandmark> landmarks,
            List<CourtFloorPlanService.PhysicalCourt> units
    ) {
        if (draft.version() != expectedVersion) {
            throw new BusinessConflictException(ErrorCode.FLOORPLAN_VERSION_CONFLICT);
        }
        validatePlacements(draft, placements, units);
        validateLandmarks(draft, landmarks);
    }

    public static void validatePlacements(
            CourtFloorPlanService.Draft draft,
            List<CourtFloorPlanService.CourtPlacement> placements,
            List<CourtFloorPlanService.PhysicalCourt> units
    ) {
        var remaining = units.stream()
                .map(CourtFloorPlanService.PhysicalCourt::id)
                .collect(Collectors.toCollection(HashSet::new));
        if (placements.size() != remaining.size()) {
            throw new IllegalArgumentException(Messages.get("floorplan.placement_count_mismatch"));
        }
        var labels = new HashSet<String>();
        for (int index = 0; index < placements.size(); index++) {
            CourtFloorPlanService.CourtPlacement court = placements.get(index);
            if (!remaining.remove(court.unitId())) {
                throw new IllegalArgumentException(Messages.get("floorplan.unit_duplicate_or_foreign"));
            }
            if (!labels.add(court.label().toLowerCase(Locale.ROOT))) {
                throw new IllegalArgumentException(Messages.get("floorplan.placement_label_duplicate"));
            }
            VenueFloorGeometry.Rectangle rect = court.toGeometryRectangle();
            if (!VenueFloorGeometry.inside(rect, draft.widthCm(), draft.lengthCm())) {
                throw new IllegalArgumentException(Messages.get("floorplan.placement_out_of_bounds", court.label()));
            }
            for (int prior = 0; prior < index; prior++) {
                CourtFloorPlanService.CourtPlacement other = placements.get(prior);
                if (VenueFloorGeometry.overlaps(rect, other.toGeometryRectangle())) {
                    throw new IllegalArgumentException(
                            Messages.get("floorplan.placement_overlap", court.label(), other.label())
                    );
                }
            }
        }
    }

    public static void validateLandmarks(
            CourtFloorPlanService.Draft draft,
            List<CourtFloorPlanService.FloorLandmark> landmarks
    ) {
        for (CourtFloorPlanService.FloorLandmark lm : landmarks) {
            if (lm.xCm() + lm.widthCm() > draft.widthCm() || lm.yCm() + lm.lengthCm() > draft.lengthCm()) {
                throw new IllegalArgumentException(Messages.get("floorplan.landmark_out_of_bounds", lm.label()));
            }
        }
    }
}

