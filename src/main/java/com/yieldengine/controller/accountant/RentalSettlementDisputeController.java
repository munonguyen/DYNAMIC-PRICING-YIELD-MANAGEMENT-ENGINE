package com.yieldengine.controller.accountant;

import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.RentalDisputeService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class RentalSettlementDisputeController {
    private final RentalDisputeService service;
    private final RbacGuard roles;
    public record Note(@NotBlank @Size(max=1000) String reason) {}

    @PostMapping("/bookings/{id}/settlement-dispute")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void open(@PathVariable UUID id, @Valid @RequestBody Note note) {
        service.open(id, roles.requireAuthenticated().userId(), note.reason());
    }

    @GetMapping("/finance/settlement-disputes")
    public List<RentalDisputeService.Dispute> pending() {
        roles.requirePlatformRole("ACCOUNTANT","ADMIN");
        return service.pending();
    }

    @PostMapping("/finance/settlement-disputes/{id}/release")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void release(@PathVariable UUID id, @Valid @RequestBody Note note) {
        service.release(id, roles.requirePlatformRole("ACCOUNTANT","ADMIN").userId(), note.reason());
    }
}
