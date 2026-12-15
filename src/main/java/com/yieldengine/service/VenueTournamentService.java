package com.yieldengine.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.*;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.custom.EditorialArticleRepositoryCustom;
import com.yieldengine.service.EditorialArticleService.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

import static com.yieldengine.repository.custom.EditorialArticleRepositoryCustomImpl.FEED;

@Service
@RequiredArgsConstructor
public class VenueTournamentService {
    public static final String ENTRY_CONSENT_VERSION = "venue-tournament-entry-v1";
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final EditorialArticleRepositoryCustom articles;

    public record Player(@NotBlank @Size(max=100) String name, @Size(max=60) String position) {}
    // The first member is the registering player or captain and owns the contact details.
    public record Entry(@NotBlank @Pattern(regexp="[+]?[0-9]{8,15}") String phone,
                        @Email @NotBlank @Size(max=200) String email,
                        @Size(max=100) String teamName, @Size(max=500) String answer,
                        @NotEmpty @Size(max=30) List<@NotNull @Valid Player> players,
                        @AssertTrue boolean consent) {}
    public record Receipt(Instant submittedAt, Instant consentedAt, String consentVersion, Entry entry) {}
    public record Status(int registered, Receipt mine) {}
    public record Roster(List<Receipt> entries, int total) {}

    @Transactional(readOnly = true)
    public List<Article> managed(SessionPrincipal actor, PublishingContext context) {
        if (context.venues().isEmpty()) return List.of();
        var ids = context.venues().stream().map(PublishingVenue::tenantId)
                .filter(id -> actor.hasTenantRole(id, "STAFF", "MANAGER")).toList();
        if (ids.isEmpty()) return List.of();
        return jdbc.query(FEED + " WHERE content->>'category'='TOURNAMENT' AND tenant_id IN ("
                        + String.join(",", Collections.nCopies(ids.size(), "?")) + ") ORDER BY published_at DESC,id DESC",
                (rs,i) -> EditorialArticleService.decode(json, rs.getString(1)), ids.toArray());
    }

    // Serialize signup, withdrawal, edits and cancellation on the same parent row.
    private Article locked(String slug) {
        var owner = articles.findAuthorshipBySlug(slug).orElseThrow(VenueTournamentService::missing);
        var article = articles.findContentBySlug(slug).map(s -> EditorialArticleService.decode(json, s)).orElseThrow(VenueTournamentService::missing);
        if (article.category() != Category.TOURNAMENT || article.event() == null || owner.tenantId() == null
                || !owner.tenantId().equals(article.event().tenantId())) throw missing();
        return article;
    }

    private static ResourceNotFoundException missing() {
        return new ResourceNotFoundException(Messages.get("editorial.not_found"));
    }

    private boolean active(UUID id) {
        return !jdbc.queryForList("SELECT id FROM tenants WHERE id=? AND status='ACTIVE' FOR SHARE", UUID.class, id).isEmpty();
    }

    private static AppException conflict(String key) {
        return new AppException(ErrorCode.DATA_CONFLICT, Messages.get("editorial.entry." + key));
    }

    void checkEdit(Article previous, EventDetails next) {
        var before = previous.event();
        if (before == null || before.registration() == null || before.registered() == 0) return;
        if (!Objects.equals(before.registration(), next.registration()) || !Objects.equals(before.format(), next.format())
                || !before.sportName().equals(next.sportName()) || next.capacity() == null || next.capacity() < before.registered()) {
            throw conflict("locked");
        }
    }

    private Receipt receipt(Instant time, Instant consentedAt, String consentVersion, String data) {
        try { return new Receipt(time, consentedAt, consentVersion, json.readValue(data, Entry.class)); }
        catch (JsonProcessingException e) { throw new IllegalStateException("Invalid stored entry", e); }
    }

    @Transactional
    public Roster roster(SessionPrincipal actor, String slug, int page) {
        Article cup = locked(slug);
        UUID venue = cup.event().tenantId();
        if (!actor.hasTenantRole(venue, "MANAGER", "STAFF") || !active(venue)) {
            throw new ForbiddenAccessException(ErrorCode.AUTH_FORBIDDEN_TENANT_ACCESS);
        }
        if (cup.event().registration() == null) throw missing();
        return new Roster(jdbc.query("""
                SELECT submitted_at, consented_at, consent_version, entry FROM venue_tournament_entries WHERE article_id=?
                ORDER BY submitted_at,user_id LIMIT 25 OFFSET ?
                """, (rs,i) -> receipt(rs.getTimestamp(1).toInstant(), rs.getTimestamp(2).toInstant(), rs.getString(3), rs.getString(4)), cup.id(), Math.max(0,page)*25L),
                cup.event().registered());
    }

    @Transactional
    public Status status(UUID user, String slug) {
        var cup = locked(slug);
        if (cup.event().registration() == null) throw missing();
        var mine = jdbc.query("SELECT submitted_at,consented_at,consent_version,entry FROM venue_tournament_entries WHERE article_id=? AND user_id=?",
                (rs,i) -> receipt(rs.getTimestamp(1).toInstant(), rs.getTimestamp(2).toInstant(), rs.getString(3), rs.getString(4)), cup.id(), user);
        return new Status(cup.event().registered(), mine.stream().findFirst().orElse(null));
    }

    private static boolean open(EventDetails event) {
        return event.registration() != null && event.status() == EventStatus.SCHEDULED
                && Instant.now().isBefore(Objects.requireNonNullElse(event.registrationDeadline(), event.startsAt()));
    }

    @Transactional
    public Status register(UUID user, String slug, Entry entry) {
        Article cup = locked(slug);
        EventDetails event = cup.event();
        if (!active(event.tenantId()) || !open(event) || event.registered() >= event.capacity()) throw conflict("closed");
        Registration form = event.registration();
        boolean team = form.mode() == EntryMode.TEAM;
        if (entry.players().size() < form.minPlayers() || entry.players().size() > form.maxPlayers()
                || (team && (entry.teamName() == null || entry.teamName().isBlank()))
                || (!team && entry.teamName() != null)
                || (form.question() != null && !form.question().isBlank() && (entry.answer() == null || entry.answer().isBlank()))) {
            throw new AppException(ErrorCode.INVALID_ARGUMENT, Messages.get("editorial.entry.invalid"));
        }
        try {
            int added = jdbc.update("""
                    INSERT INTO venue_tournament_entries(article_id,user_id,consent_version,entry) VALUES (?,?,?,CAST(? AS jsonb))
                    ON CONFLICT DO NOTHING
                    """, cup.id(), user, ENTRY_CONSENT_VERSION, json.writeValueAsString(entry));
            if (added == 0) throw conflict("duplicate");
        } catch (JsonProcessingException e) { throw new IllegalStateException("Cannot store entry", e); }
        return status(user, slug);
    }

    @Transactional
    public Status withdraw(UUID user, String slug) {
        var cup = locked(slug);
        if (!open(cup.event()) && cup.event().status() != EventStatus.CANCELLED) throw conflict("closed");
        jdbc.update("DELETE FROM venue_tournament_entries WHERE article_id=? AND user_id=?", cup.id(), user);
        return status(user, slug);
    }
}
