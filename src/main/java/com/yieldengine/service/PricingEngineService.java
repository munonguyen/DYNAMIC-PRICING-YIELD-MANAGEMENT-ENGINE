package com.yieldengine.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.yieldengine.i18n.Messages;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.dto.PricingAuditDto;
import com.yieldengine.dto.response.PriceQuoteResponse;
import com.yieldengine.entity.*;
import com.yieldengine.enums.TokenPurpose;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.repository.*;
import com.yieldengine.utils.MoneyMathUtils;
import com.yieldengine.utils.TimeAndRangeUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class PricingEngineService {

    private final TimeSlotRepository timeSlotRepository;
    private final SlotInventoryRepository slotInventoryRepository;
    private final ResourceGroupRepository resourceGroupRepository;
    private final YieldRuleSetRepository yieldRuleSetRepository;
    private final YieldMatrixRuleRepository yieldMatrixRuleRepository;
    private final TimeOfDayFactorRepository timeOfDayFactorRepository;
    private final ContextFactorRepository contextFactorRepository;
    private final SlotPriceCurrentRepository slotPriceCurrentRepository;
    private final TokenSigningKeyRepository tokenSigningKeyRepository;
    private final PriceLockTokenService priceLockTokenService;
    private final ObjectMapper objectMapper;

    @Transactional(readOnly = true)
    public PriceQuoteResponse getPriceQuote(UUID groupId, Instant slotStart, String userId) {
        return getPriceQuote(groupId, slotStart, userId, 1);
    }

    @Transactional(readOnly = true)
    public PriceQuoteResponse getPriceQuote(UUID groupId, Instant slotStart, String userId, int durationSlots) {
        ResourceGroup group = resourceGroupRepository.findById(groupId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("pricing.group_not_found")));
        Instant now = Instant.now();
        TimeSlotSequenceHelper.validateAdvanceHorizon(group, slotStart, now);
        if (group.getRentalMode() == com.yieldengine.enums.RentalMode.METERED) {
            return computeMeteredCapQuote(group, slotStart, userId, now);
        }
        List<TimeSlot> slots = TimeSlotSequenceHelper.resolveConsecutiveSlots(
                timeSlotRepository, group, slotStart, durationSlots, true
        );
        InventoryService.requireOpenForBooking(group, slots.get(0), now);
        if (slots.size() == 1) {
            return computeQuote(slots.get(0), userId, now);
        }
        return computeMultiSlotQuote(slots, userId, now);
    }

    private PriceQuoteResponse computeMeteredCapQuote(ResourceGroup group, Instant slotStart, String userId, Instant now) {
        if (group.getSlotMinutes() == null || group.getSlotMinutes() != 60
                || group.getMeteredHourlyRateVnd() == null || group.getMeteredHourlyRateVnd() <= 0) {
            throw new BusinessConflictException("METERED_POLICY_INVALID", Messages.get("inventory.metered_config_invalid"));
        }
        int capSlots = group.resolvedMaxDurationHours();
        List<TimeSlot> slots = TimeSlotSequenceHelper.resolveConsecutiveSlots(
                timeSlotRepository, group, slotStart, capSlots, true
        );
        TimeSlot first = slots.get(0);
        TimeSlot last = slots.get(slots.size() - 1);
        InventoryService.requireOpenForBooking(group, first, now);
        if (!com.yieldengine.record.marketplace.OperatingHoursWindow.scheduleCovers(
                group.getOperatingHours(), slotStart, last.getSlotEnd(),
                TimeAndRangeUtils.resolveZoneId(group.getTimezone()))) {
            throw new BusinessConflictException("VENUE_CLOSED", Messages.get("booking.venue_closed_in_window"));
        }

        long capPrice = BigDecimal.valueOf(group.getMeteredHourlyRateVnd())
                .multiply(BigDecimal.valueOf(capSlots))
                .setScale(0, RoundingMode.HALF_UP)
                .longValueExact();
        UUID tokenJti = UUID.randomUUID();
        Instant expiresAt = now.plus(Duration.ofMinutes(10));
        String kid = getActivePriceKeyId();
        String token = priceLockTokenService.generateToken(
                kid, tokenJti, group.getTenant().getId(), userId, group.getId(), slotStart,
                last.getSlotEnd(), capSlots, capPrice, expiresAt
        );
        BigDecimal rateOne = BigDecimal.ONE;
        PricingAuditDto audit = PricingAuditDto.builder()
                .basePrice(capPrice)
                .timeMultiplier(rateOne)
                .matrixMultiplier(rateOne)
                .contextMultiplier(rateOne)
                .rawPrice(BigDecimal.valueOf(capPrice))
                .clampedPrice(capPrice)
                .occupancyPercentage(BigDecimal.ZERO)
                .leadHours(BigDecimal.valueOf(Duration.between(now, slotStart).toSeconds())
                        .divide(BigDecimal.valueOf(3600), 4, RoundingMode.HALF_UP))
                .calculatedAt(now)
                .build();
        return PriceQuoteResponse.builder()
                .groupId(group.getId())
                .slotStart(slotStart)
                .slotEnd(last.getSlotEnd())
                .durationSlots(capSlots)
                .currentPrice(capPrice)
                .priceLockToken(token)
                .tokenJti(tokenJti)
                .kid(kid)
                .expiresAt(expiresAt)
                .audit(audit)
                .build();
    }

    public PriceQuoteResponse computeQuote(TimeSlot timeSlot, String userId, Instant calculationTime) {
        PricingAuditDto audit = calculatePrice(timeSlot, calculationTime);

        UUID tokenJti = UUID.randomUUID();
        Instant expiresAt = calculationTime.plus(Duration.ofMinutes(10));
        String kid = getActivePriceKeyId();

        String token = priceLockTokenService.generateToken(
                kid,
                tokenJti,
                timeSlot.getTenantId(),
                userId,
                timeSlot.getGroupId(),
                timeSlot.getSlotStart(),
                timeSlot.getSlotEnd(),
                1,
                audit.getClampedPrice(),
                expiresAt
        );

        return PriceQuoteResponse.builder()
                .groupId(timeSlot.getGroupId())
                .slotStart(timeSlot.getSlotStart())
                .slotEnd(timeSlot.getSlotEnd())
                .durationSlots(1)
                .currentPrice(audit.getClampedPrice())
                .priceLockToken(token)
                .tokenJti(tokenJti)
                .kid(kid)
                .expiresAt(expiresAt)
                .audit(audit)
                .build();
    }

    private PriceQuoteResponse computeMultiSlotQuote(List<TimeSlot> slots, String userId, Instant calculationTime) {
        TimeSlot first = slots.get(0);
        TimeSlot last = slots.get(slots.size() - 1);
        long sumBase = 0L;
        BigDecimal sumRaw = BigDecimal.ZERO;
        long sumClamped = 0L;
        PricingAuditDto firstAudit = null;

        for (TimeSlot slot : slots) {
            PricingAuditDto stepAudit = calculatePrice(slot, calculationTime);
            if (firstAudit == null) {
                firstAudit = stepAudit;
            }
            sumBase += stepAudit.getBasePrice();
            sumRaw = sumRaw.add(stepAudit.getRawPrice());
            sumClamped += stepAudit.getClampedPrice();
        }

        PricingAuditDto combinedAudit = PricingAuditDto.builder()
                .basePrice(sumBase)
                .timeMultiplier(firstAudit.getTimeMultiplier())
                .matrixMultiplier(firstAudit.getMatrixMultiplier())
                .contextMultiplier(firstAudit.getContextMultiplier())
                .rawPrice(sumRaw)
                .clampedPrice(sumClamped)
                .occupancyPercentage(firstAudit.getOccupancyPercentage())
                .leadHours(firstAudit.getLeadHours())
                .calculatedAt(calculationTime)
                .build();

        UUID tokenJti = UUID.randomUUID();
        Instant expiresAt = calculationTime.plus(Duration.ofMinutes(10));
        String kid = getActivePriceKeyId();
        int count = slots.size();

        String token = priceLockTokenService.generateToken(
                kid,
                tokenJti,
                first.getTenantId(),
                userId,
                first.getGroupId(),
                first.getSlotStart(),
                last.getSlotEnd(),
                count,
                sumClamped,
                expiresAt
        );

        return PriceQuoteResponse.builder()
                .groupId(first.getGroupId())
                .slotStart(first.getSlotStart())
                .slotEnd(last.getSlotEnd())
                .durationSlots(count)
                .currentPrice(sumClamped)
                .priceLockToken(token)
                .tokenJti(tokenJti)
                .kid(kid)
                .expiresAt(expiresAt)
                .audit(combinedAudit)
                .build();
    }

    public PricingAuditDto calculatePrice(TimeSlot timeSlot, Instant calculationTime) {
        ResourceGroup group = resourceGroupRepository.findById(timeSlot.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found: " + timeSlot.getGroupId()));

        Long basePrice = group.getBasePrice();
        Long minPrice = group.getMinPrice();
        Long maxPrice = group.getMaxPrice();

        BigDecimal occupancyPct = calculateOccupancyPercentage(timeSlot.getGroupId(), timeSlot.getSlotStart(), timeSlot.getTotalCapacity());
        BigDecimal leadHours = calculateLeadTimeHours(timeSlot.getSlotStart(), calculationTime);

        Optional<YieldRuleSet> activeRuleSet = yieldRuleSetRepository.findActiveRuleSetForTime(group.getId(), timeSlot.getSlotStart());

        ZoneId groupZone = TimeAndRangeUtils.resolveZoneId(group.getTimezone());
        BigDecimal timeMultiplier = calculateTimeMultiplier(activeRuleSet, timeSlot.getSlotStart(), groupZone);
        BigDecimal matrixMultiplier = resolveMatrixMultiplier(activeRuleSet, occupancyPct, leadHours);
        BigDecimal contextMultiplier = resolveContextMultiplier(group.getId(), timeSlot.getSlotStart(), timeSlot.getContextMultiplier());

        BigDecimal rawPrice = BigDecimal.valueOf(basePrice)
                .multiply(timeMultiplier)
                .multiply(matrixMultiplier)
                .multiply(contextMultiplier)
                .setScale(2, RoundingMode.HALF_UP);

        long clampedPrice = MoneyMathUtils.roundAndClampPrice(rawPrice, minPrice, maxPrice);

        return PricingAuditDto.builder()
                .basePrice(basePrice)
                .timeMultiplier(timeMultiplier)
                .matrixMultiplier(matrixMultiplier)
                .contextMultiplier(contextMultiplier)
                .rawPrice(rawPrice)
                .clampedPrice(clampedPrice)
                .occupancyPercentage(occupancyPct)
                .leadHours(leadHours)
                .calculatedAt(calculationTime)
                .build();
    }

    @Transactional
    public void recalculateAndSnapshot(TimeSlot timeSlot) {
        Instant now = Instant.now();
        Optional<YieldRuleSet> ruleSetOpt = yieldRuleSetRepository.findActiveRuleSetForTime(
                timeSlot.getGroupId(), timeSlot.getSlotStart());
        if (ruleSetOpt.isEmpty()) {
            return;
        }

        PricingAuditDto audit = calculatePrice(timeSlot, now);
        YieldRuleSet ruleSet = ruleSetOpt.get();
        try {
            slotPriceCurrentRepository.savePriceIfSequenceHigher(
                    timeSlot.getGroupId(),
                    timeSlot.getSlotStart(),
                    timeSlot.getTenantId(),
                    audit.getClampedPrice(),
                    ruleSet.getId(),
                    objectMapper.writeValueAsString(audit.toMap()),
                    now.toEpochMilli()
            );
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(Messages.get("pricing.encode_failed"), e);
        }
    }

    public BigDecimal calculateOccupancyPercentage(UUID groupId, Instant slotStart, int totalCapacity) {
        if (totalCapacity <= 0) {
            return BigDecimal.ZERO;
        }
        Optional<SlotInventory> inventoryOpt = slotInventoryRepository.findById(new SlotId(groupId, slotStart));
        int occupied = inventoryOpt.map(inv -> inv.getHeldCount() + inv.getConfirmedCount()).orElse(0);

        return BigDecimal.valueOf(occupied)
                .multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(totalCapacity), 2, RoundingMode.HALF_UP);
    }

    public BigDecimal calculateLeadTimeHours(Instant slotStart, Instant calculationTime) {
        return TimeAndRangeUtils.nonNegativeLeadHours(calculationTime, slotStart);
    }

    private BigDecimal calculateTimeMultiplier(Optional<YieldRuleSet> ruleSetOpt, Instant slotStart, ZoneId zoneId) {
        ZonedDateTime zdt = slotStart.atZone(zoneId);
        short dayOfWeek = (short) zdt.getDayOfWeek().getValue();
        short hour = (short) zdt.getHour();

        if (ruleSetOpt.isPresent()) {
            Optional<TimeOfDayFactor> factorOpt = timeOfDayFactorRepository.findMatchingFactor(ruleSetOpt.get().getId(), dayOfWeek, hour);
            if (factorOpt.isPresent()) {
                return factorOpt.get().getMultiplier();
            }
        }

        if (hour >= 17 && hour <= 21) {
            return BigDecimal.valueOf(1.2000);
        } else if (hour >= 6 && hour <= 8) {
            return BigDecimal.valueOf(1.1000);
        } else if (hour >= 9 && hour <= 16) {
            return BigDecimal.valueOf(0.8500);
        }
        return BigDecimal.valueOf(1.0000);
    }

    private BigDecimal resolveMatrixMultiplier(Optional<YieldRuleSet> ruleSetOpt, BigDecimal occupancyPct, BigDecimal leadHours) {
        if (ruleSetOpt.isPresent()) {
            Optional<YieldMatrixRule> matchingRule = yieldMatrixRuleRepository.findMatchingRule(ruleSetOpt.get().getId(), occupancyPct, leadHours);
            if (matchingRule.isPresent()) {
                return matchingRule.get().getMultiplier();
            }
        }
        return fallbackMatrixMultiplier(occupancyPct, leadHours);
    }

    private BigDecimal resolveContextMultiplier(UUID groupId, Instant slotStart, BigDecimal baseMultiplier) {
        BigDecimal mult = baseMultiplier != null ? baseMultiplier : BigDecimal.valueOf(1.0000);
        List<ContextFactor> factors = contextFactorRepository.findActiveContextFactors(groupId, slotStart);
        for (ContextFactor cf : factors) {
            mult = mult.multiply(cf.getMultiplier());
        }
        return mult;
    }

    public String getActivePriceKeyId() {
        return tokenSigningKeyRepository.findFirstByPurposeAndStatusOrderByNotBeforeDesc(TokenPurpose.PRICE_LOCK.name(), "ACTIVE")
                .map(TokenSigningKey::getKid)
                .orElse("KEY_2026_V1");
    }

    public String getActiveQrKeyId() {
        return tokenSigningKeyRepository.findFirstByPurposeAndStatusOrderByNotBeforeDesc(TokenPurpose.QR_CHECKIN.name(), "ACTIVE")
                .map(TokenSigningKey::getKid)
                .orElse("QR_KEY_2026_V1");
    }

    public static BigDecimal fallbackMatrixMultiplier(BigDecimal occ, BigDecimal lead) {
        double o = occ.doubleValue();
        double h = lead.doubleValue();

        if (o < 30.0) {
            if (h >= 72.0) return BigDecimal.valueOf(0.9000);
            if (h >= 12.0) return BigDecimal.valueOf(1.0000);
            if (h >= 2.0)  return BigDecimal.valueOf(0.8500);
            return BigDecimal.valueOf(0.7000);
        } else if (o < 70.0) {
            if (h >= 72.0) return BigDecimal.valueOf(1.0000);
            if (h >= 12.0) return BigDecimal.valueOf(1.0500);
            if (h >= 2.0)  return BigDecimal.valueOf(1.0000);
            return BigDecimal.valueOf(0.9000);
        } else if (o < 90.0) {
            if (h >= 72.0) return BigDecimal.valueOf(1.1500);
            if (h >= 12.0) return BigDecimal.valueOf(1.2000);
            if (h >= 2.0)  return BigDecimal.valueOf(1.2500);
            return BigDecimal.valueOf(1.1500);
        } else {
            if (h >= 72.0) return BigDecimal.valueOf(1.3000);
            if (h >= 12.0) return BigDecimal.valueOf(1.4000);
            if (h >= 2.0)  return BigDecimal.valueOf(1.5000);
            return BigDecimal.valueOf(1.4500);
        }
    }
}
