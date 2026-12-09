package com.yieldengine.service;

import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.complaint.ComplaintRecords.*;
import com.yieldengine.repository.CustomerComplaintRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.security.RbacGuard;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/** Stores bounded private attachments with case authorization and immutable content hashes. */
@Service
@RequiredArgsConstructor
public class ComplaintEvidenceService {
    private final CustomerComplaintService service;
    private final CustomerComplaintRepository cases;
    private final ReservationRepository reservations;
    private final RbacGuard roles;

    @Transactional
    public Detail upload(UUID id, MultipartFile file) {
        var current = service.authorized(id);
        if (file == null || file.isEmpty() || file.getSize() > 5 * 1024 * 1024)
            throw new IllegalArgumentException("Choose a JPG, PNG or PDF file up to 5 MB.");
        reservations
                .lockByReservationId(current.reservationId())
                .orElseThrow(() -> new ResourceNotFoundException("Reservation not found."));
        cases.lock(id);
        current = service.authorized(id);
        if (!CustomerComplaintService.acceptsUpdates(current.status()))
            throw new BusinessConflictException("Evidence is closed after the decision.");
        if (cases.evidence(id).size() >= 5)
            throw new BusinessConflictException(
                    "A complaint may contain up to five evidence files.");
        try {
            byte[] bytes = file.getBytes();
            String type = type(bytes);
            String name =
                    Optional.ofNullable(file.getOriginalFilename())
                            .orElse("evidence")
                            .replaceAll("[^\\p{L}\\p{N}._ -]", "_");
            if (name.length() > 160) name = name.substring(name.length() - 160);
            String sha =
                    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
            var actor = roles.requireAuthenticated();
            cases.evidence(id, actor.userId(), name, type, bytes, sha);
            cases.event(
                    id,
                    actor.userId(),
                    CustomerComplaintService.finance(actor) ? "ACCOUNTANT" : "USER",
                    "EVIDENCE_ADDED",
                    name);
            cases.update(
                    id, current.status(), current.approvedAmount(), current.refundObligationId());
            return service.detail(id);
        } catch (IOException e) {
            throw new IllegalArgumentException("Cannot read evidence file.", e);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Transactional(readOnly = true)
    public EvidenceContent download(UUID id, UUID evidenceId) {
        service.authorized(id);
        return cases.content(id, evidenceId)
                .orElseThrow(() -> new ResourceNotFoundException("Evidence not found."));
    }

    private static String type(byte[] b) {
        if (b.length >= 8
                && b[0] == (byte) 137
                && b[1] == 80
                && b[2] == 78
                && b[3] == 71
                && b[4] == 13
                && b[5] == 10
                && b[6] == 26
                && b[7] == 10) return "image/png";
        if (b.length >= 3 && b[0] == (byte) 255 && b[1] == (byte) 216 && b[2] == (byte) 255)
            return "image/jpeg";
        if (b.length >= 5
                && b[0] == '%'
                && b[1] == 'P'
                && b[2] == 'D'
                && b[3] == 'F'
                && b[4] == '-') return "application/pdf";
        throw new IllegalArgumentException("Evidence content must be a JPG, PNG or PDF file.");
    }
}
