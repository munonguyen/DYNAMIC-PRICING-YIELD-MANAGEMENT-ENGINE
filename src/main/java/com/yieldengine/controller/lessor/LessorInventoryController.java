package com.yieldengine.controller.lessor;

import com.yieldengine.constant.SystemConstant;
import com.yieldengine.dto.request.CreateTimeSlotRequest;
import com.yieldengine.dto.request.ResourceGroupRequest;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.entity.TimeSlot;
import com.yieldengine.record.marketplace.PublishedListingResponse;
import com.yieldengine.record.marketplace.AddCourtUnitsRequest;
import com.yieldengine.record.marketplace.PhysicalUnitDto;
import com.yieldengine.record.marketplace.UnitRetirementResult;
import com.yieldengine.record.marketplace.UpdateCourtGroupRequest;
import com.yieldengine.record.marketplace.UpdateCourtUnitRequest;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.CourtFloorPlanService;
import com.yieldengine.service.VenueMasterFloorService;
import com.yieldengine.service.InventoryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Tag(name = "[ROLE: MANAGER] Court Groups, Slots & Publishing", description = "Create court groups, manage time slots and toggle marketplace visibility")
@RestController
@RequestMapping("/api/v1/inventory")
@RequiredArgsConstructor
public class LessorInventoryController {

    private final InventoryService inventoryService;
    private final RbacGuard rbacGuard;
    private final CourtFloorPlanService courtFloors;
    private final VenueMasterFloorService masterFloors;

    @Operation(summary = "[MANAGER] Read venue floor plan and inventory across sports")
    @GetMapping("/venue-floor-plan")
    public ResponseEntity<VenueMasterFloorService.Editor> getVenueFloor(@RequestParam(required = false) UUID tenantId) {
        UUID tenant = rbacGuard.resolveAuthorizedTenantId(tenantId, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(masterFloors.loadEditor(tenant));
    }

    @Operation(summary = "[MANAGER] Save draft, publish or withdraw the venue floor plan")
    @PutMapping("/venue-floor-plan")
    public ResponseEntity<VenueMasterFloorService.Layout> saveVenueFloor(@RequestParam(required = false) UUID tenantId,
            @Valid @RequestBody VenueMasterFloorService.Save request) {
        UUID tenant = rbacGuard.resolveAuthorizedTenantId(tenantId, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(masterFloors.save(tenant, request));
    }


    @Operation(summary = "[MANAGER] Read floor plan and physical courts for editing")
    @GetMapping("/groups/{id}/floor-plan")
    public ResponseEntity<CourtFloorPlanService.Editor> getFloorPlan(@PathVariable UUID id,
            @RequestParam(required = false) UUID tenantId) {
        UUID tenant = rbacGuard.resolveAuthorizedTenantId(tenantId, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(courtFloors.load(tenant, id));
    }

    @Operation(summary = "[MANAGER] Save a versioned floor plan for existing physical courts")
    @PutMapping("/groups/{id}/floor-plan")
    public ResponseEntity<CourtFloorPlanService.Layout> saveFloorPlan(@PathVariable UUID id,
            @RequestParam(required = false) UUID tenantId, @Valid @RequestBody CourtFloorPlanService.Draft draft) {
        UUID tenant = rbacGuard.resolveAuthorizedTenantId(tenantId, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(courtFloors.save(tenant, id, draft));
    }

    @Operation(summary = "[MANAGER] Create a court group and auto-generate physical courts (UC-07)")
    @PostMapping("/groups")
    public ResponseEntity<ResourceGroup> createResourceGroup(@Valid @RequestBody ResourceGroupRequest request) {
        request.setTenantId(rbacGuard.resolveAuthorizedTenantId(request.getTenantId(), SystemConstant.ROLE_MANAGER));
        ResourceGroup group = inventoryService.createResourceGroup(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(group);
    }

    @GetMapping("/groups")
    public List<PublishedListingResponse> listManagedGroups(@RequestParam(required = false) UUID tenantId) {
        return inventoryService.listManagedGroups(rbacGuard.resolveAuthorizedTenantId(
                tenantId, SystemConstant.ROLE_MANAGER, SystemConstant.ROLE_STAFF));
    }

    @PatchMapping("/groups/{id}/settings")
    public ResponseEntity<Void> updateGroup(@PathVariable UUID id, @Valid @RequestBody UpdateCourtGroupRequest request) {
        requireGroupManager(id);
        inventoryService.updateGroup(id, request);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "[MANAGER] List physical court units belonging to a group")
    @GetMapping("/groups/{id}/units")
    public List<PhysicalUnitDto> listGroupUnits(@PathVariable UUID id) {
        requireGroupManager(id);
        return inventoryService.listGroupUnits(id);
    }

    @Operation(summary = "[MANAGER] Add new physical court units to a group and sync future open slots")
    @PostMapping("/groups/{id}/units")
    public ResponseEntity<List<PhysicalUnitDto>> addGroupUnits(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "false") boolean createdOnly,
            @Valid @RequestBody AddCourtUnitsRequest request
    ) {
        requireGroupManager(id);
        return ResponseEntity.status(HttpStatus.CREATED).body(inventoryService.addGroupUnits(id, request, createdOnly));
    }

    @Operation(summary = "[MANAGER] Rename a physical court unit or toggle ACTIVE / MAINTENANCE / RETIRED")
    @PatchMapping("/units/{unitId}")
    public PhysicalUnitDto updateGroupUnit(
            @PathVariable UUID unitId,
            @Valid @RequestBody UpdateCourtUnitRequest request
    ) {
        rbacGuard.requireAuthenticated();
        UUID tenantId = inventoryService.getUnitTenantId(unitId);
        rbacGuard.requireTenantRoleOrAdmin(tenantId, SystemConstant.ROLE_MANAGER);
        return inventoryService.updateGroupUnit(unitId, request);
    }

    @Operation(summary = "[MANAGER] Delete or retire a physical court unit and reassign transferable active bookings/holds")
    @DeleteMapping("/units/{unitId}")
    public UnitRetirementResult deleteGroupUnit(
            @PathVariable UUID unitId,
            @RequestParam(defaultValue = "true") boolean reassignActiveOrders
    ) {
        rbacGuard.requireAuthenticated();
        UUID tenantId = inventoryService.getUnitTenantId(unitId);
        rbacGuard.requireTenantRoleOrAdmin(tenantId, SystemConstant.ROLE_MANAGER);
        return inventoryService.retireGroupUnit(unitId, reassignActiveOrders);
    }

    @Operation(summary = "[MANAGER / PUBLIC] Get court group details by ID")
    @GetMapping("/groups/{id}")
    public ResponseEntity<ResourceGroup> getResourceGroup(@PathVariable UUID id) {
        return ResponseEntity.ok(inventoryService.getVisibleResourceGroup(id));
    }

    @Operation(summary = "[MANAGER] Publish a court group to Marketplace listings (UC-08)")
    @PostMapping("/groups/{id}/publish")
    public ResponseEntity<ResourceGroup> publishGroup(@PathVariable UUID id) {
        requireGroupManager(id);
        return ResponseEntity.ok(inventoryService.updatePublishStatus(id, true));
    }

    @Operation(summary = "[MANAGER] Unpublish a court group from Marketplace listings (UC-08)")
    @PostMapping("/groups/{id}/unpublish")
    public ResponseEntity<ResourceGroup> unpublishGroup(@PathVariable UUID id) {
        requireGroupManager(id);
        return ResponseEntity.ok(inventoryService.updatePublishStatus(id, false));
    }

    @Operation(summary = "[MANAGER] Generate a business time slot and snapshot initial dynamic price")
    @PostMapping("/slots")
    public ResponseEntity<TimeSlot> createTimeSlot(@Valid @RequestBody CreateTimeSlotRequest request) {
        requireGroupManager(request.getGroupId());
        TimeSlot slot = inventoryService.createTimeSlot(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(slot);
    }

    @Operation(summary = "[MANAGER / PUBLIC] Query time slots for a group within a time range")
    @GetMapping("/groups/{groupId}/slots")
    public ResponseEntity<List<TimeSlot>> getSlots(
            @PathVariable UUID groupId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant start,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant end
    ) {
        inventoryService.getVisibleResourceGroup(groupId);
        return ResponseEntity.ok(inventoryService.getSlots(groupId, start, end));
    }

    private void requireGroupManager(UUID groupId) {
        rbacGuard.requireAuthenticated();
        ResourceGroup group = inventoryService.getResourceGroup(groupId);
        rbacGuard.requireTenantRoleOrAdmin(group.getTenant().getId(), SystemConstant.ROLE_MANAGER);
    }
}

