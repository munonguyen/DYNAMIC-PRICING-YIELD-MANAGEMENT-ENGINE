package com.yieldengine.validate;

import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.entity.Unit;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.record.marketplace.AddCourtUnitsRequest;
import com.yieldengine.record.marketplace.CourtAddOn;
import com.yieldengine.record.marketplace.UpdateCourtGroupRequest;
import com.yieldengine.record.marketplace.OperatingHoursWindow;
import com.yieldengine.repository.SportTypeRepository;
import com.yieldengine.repository.UnitRepository;
import com.yieldengine.repository.YieldRuleSetRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("InventoryAndPolicyValidator unit rules")
class InventoryAndPolicyValidatorTest {

    private final InventoryAndPolicyValidator validator = new InventoryAndPolicyValidator(
            Mockito.mock(SportTypeRepository.class),
            Mockito.mock(UnitRepository.class),
            Mockito.mock(YieldRuleSetRepository.class)
    );

    @Test
    void validatesScheduleDateWindowBounds() {
        Instant now = Instant.now();
        assertDoesNotThrow(() -> validator.validateScheduleDateWindow(now, now.plus(7, ChronoUnit.DAYS)));
        assertThrows(IllegalArgumentException.class, () -> validator.validateScheduleDateWindow(now, now));
        assertThrows(IllegalArgumentException.class,
                () -> validator.validateScheduleDateWindow(now, now.plus(35, ChronoUnit.DAYS)));
    }

    @Test
    void validatesVenueOperatingHoursIncludingOvernightAndClosedDays() {
        ZoneId zone = ZoneId.of("Asia/Ho_Chi_Minh");
        LocalDate monday = LocalDate.of(2026, 12, 7);
        OperatingHoursWindow mondayNight = new OperatingHoursWindow(1, LocalTime.of(21, 0), LocalTime.of(1, 0), true);
        OperatingHoursWindow tuesdayMorning = new OperatingHoursWindow(2, LocalTime.of(0, 0), LocalTime.of(2, 0), false);
        OperatingHoursWindow.validateSchedule(List.of(mondayNight), 60);

        Instant start = monday.atTime(21, 0).atZone(zone).toInstant();
        Instant midnight = monday.plusDays(1).atStartOfDay(zone).toInstant();
        Instant afterMidnight = monday.plusDays(1).atTime(1, 0).atZone(zone).toInstant();
        assertTrue(OperatingHoursWindow.scheduleCovers(List.of(mondayNight), start, midnight, zone));
        assertTrue(OperatingHoursWindow.scheduleCovers(List.of(mondayNight), midnight, afterMidnight, zone));
        assertFalse(OperatingHoursWindow.scheduleCovers(List.of(), start, midnight, zone));
        assertThrows(IllegalArgumentException.class,
                () -> OperatingHoursWindow.validateSchedule(List.of(mondayNight, tuesdayMorning), 60));

        OperatingHoursWindow misaligned = new OperatingHoursWindow(1, LocalTime.of(6, 15), LocalTime.of(23, 0), false);
        assertThrows(IllegalArgumentException.class,
                () -> OperatingHoursWindow.validateSchedule(List.of(misaligned), 60));

        OperatingHoursWindow withSeconds = new OperatingHoursWindow(1, LocalTime.of(6, 0, 1), LocalTime.of(23, 0), false);
        assertThrows(IllegalArgumentException.class,
                () -> OperatingHoursWindow.validateSchedule(List.of(withSeconds), 60));

        OperatingHoursWindow morning = new OperatingHoursWindow(1, LocalTime.of(6, 0), LocalTime.of(12, 0), false);
        OperatingHoursWindow evening = new OperatingHoursWindow(1, LocalTime.of(12, 0), LocalTime.of(18, 0), false);
        Instant eleven = monday.atTime(11, 0).atZone(zone).toInstant();
        Instant thirteen = monday.atTime(13, 0).atZone(zone).toInstant();
        assertTrue(OperatingHoursWindow.scheduleCovers(List.of(morning, evening), eleven, thirteen, zone));

        assertDoesNotThrow(() -> OperatingHoursWindow.validateSchedule(
                OperatingHoursWindow.standardWeeklySchedule(90), 90));
        assertDoesNotThrow(() -> OperatingHoursWindow.validateSchedule(
                OperatingHoursWindow.standardWeeklySchedule(120), 120));
    }

    @Test
    void validatesGroupUpdateAndDuplicateAddOns() {
        ResourceGroup group = ResourceGroup.builder().basePrice(150000L).minPrice(100000L).maxPrice(200000L).build();
        UpdateCourtGroupRequest invalidDeposit = new UpdateCourtGroupRequest(100000L, 150000L, 200000L, (short) 30, null, null);
        assertThrows(IllegalArgumentException.class,
                () -> validator.validateGroupUpdate(group, invalidDeposit, 100000L, 150000L, 200000L));

        CourtAddOn item = new CourtAddOn("id-1", "PICKLEBALL", "DRINKS", "Nước", null, "chai", 15000, 5, null, false, true);
        UpdateCourtGroupRequest duplicateAddOns = new UpdateCourtGroupRequest(100000L, 150000L, 200000L, (short) 0, null, List.of(item, item));
        assertThrows(IllegalArgumentException.class,
                () -> validator.validateGroupUpdate(group, duplicateAddOns, 100000L, 150000L, 200000L));
    }

    @Test
    void meteredMinimumMustAlignToItsBillingIncrement() {
        assertDoesNotThrow(() -> validator.validateMeteredRentalConfig("METERED", 100_000L, 15, 30, 4, 60));
        assertThrows(IllegalArgumentException.class,
                () -> validator.validateMeteredRentalConfig("METERED", 100_000L, 15, 20, 4, 60));
    }

    @Test
    void validatesUnitBatchResolutionAndDeactivationGuards() {
        List<String> codes = validator.validateAndResolveNewUnitCodes(
                new AddCourtUnitsRequest(2, "VIP_", null),
                4,
                Set.of("VIP_01")
        );
        assertEquals(List.of("VIP_02", "VIP_03"), codes);

        List<String> normalizedPrefixCodes = validator.validateAndResolveNewUnitCodes(
                new AddCourtUnitsRequest(1, "SAN", null),
                2,
                Set.of("SAN_01", "SAN_02")
        );
        assertEquals(List.of("SAN_03"), normalizedPrefixCodes);

        assertThrows(IllegalArgumentException.class, () ->
                validator.validateAndResolveNewUnitCodes(new AddCourtUnitsRequest(5, null, null), 58, Set.of()));

        UUID u1 = UUID.randomUUID();
        Unit unit1 = Unit.builder().unitNumber("SAN_01").status("ACTIVE").build();
        unit1.setId(u1);
        assertThrows(BusinessConflictException.class,
                () -> validator.validateUnitDeactivationSafe(unit1, List.of(unit1), false, true));
        assertThrows(BusinessConflictException.class,
                () -> validator.validateUnitDeactivationSafe(unit1, List.of(unit1), true, false));
        assertDoesNotThrow(() -> validator.validateUnitDeactivationSafe(unit1, List.of(unit1), false, false));
    }
}

