package com.yieldengine.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.entity.Tenant;
import com.yieldengine.exception.AppException;
import com.yieldengine.exception.ErrorCode;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.id.UuidV7;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.custom.EditorialArticleRepositoryCustom;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.net.URI;
import java.net.URISyntaxException;
import java.text.Normalizer;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class EditorialArticleService {
    private static final DateTimeFormatter VIETNAM_DATE =
            DateTimeFormatter.ofPattern("dd/MM/uuuu").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));
    private static final BigDecimal MAX_EVENT_MONEY = new BigDecimal("1000000000000");

    private final EditorialArticleRepositoryCustom repository;
    private final ObjectMapper json;
    private final UserRepository users;
    private final TenantRepository tenants;
    private final VenueNewsDelivery delivery;
    private final VenueTournamentService tournaments;

    @Transactional(readOnly = true)
    public List<Article> list() {
        return repository.findLatestContents(100).stream().map(s -> decode(json, s)).toList();
    }

    @Transactional(readOnly = true)
    public Article read(String slug) {
        return repository.findContentBySlug(slug).map(s -> decode(json, s))
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("editorial.not_found")));
    }

    @Transactional(readOnly = true)
    public Article readById(String id) {
        return repository.findContentById(id).map(s -> decode(json, s))
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("editorial.not_found")));
    }

    /** The venue picker is based on server-side grants, independent of the selected UI role. */
    @Transactional(readOnly = true)
    public PublishingContext publishingContext(SessionPrincipal actor) {
        requireActor(actor);
        boolean admin = actor.hasPlatformRole("ADMIN");
        List<Tenant> available;
        if (admin) {
            available = tenants.findAll();
        } else {
            var ids = actor.roles() == null ? List.<UUID>of() : actor.roles().stream()
                    .filter(role -> "TENANT".equals(role.scope()) && role.tenantId() != null)
                    .filter(role -> "MANAGER".equalsIgnoreCase(role.roleCode())
                            || "STAFF".equalsIgnoreCase(role.roleCode()))
                    .map(role -> role.tenantId()).distinct().toList();
            available = ids.isEmpty() ? List.of() : tenants.findAllById(ids);
        }
        var venues = available.stream()
                .filter(tenant -> "ACTIVE".equalsIgnoreCase(tenant.getStatus()))
                .sorted(Comparator.comparing(tenant -> Objects.toString(tenant.getName(), ""),
                        String.CASE_INSENSITIVE_ORDER))
                .map(tenant -> new PublishingVenue(tenant.getId(), tenant.getName(),
                        Objects.toString(tenant.getAddress(), ""))).toList();
        return new PublishingContext(admin, venues);
    }

    @Transactional(readOnly = true)
    public List<Article> listMine(SessionPrincipal actor) {
        requireActor(actor);
        return repository.findLatestContentsByAuthor(actor.userId(), 100).stream().map(s -> decode(json, s)).toList();
    }

    @Transactional(readOnly = true)
    public List<Article> listVenueEvents(SessionPrincipal actor) {
        requireActor(actor);
        var tenantIds = publishingContext(actor).venues().stream().map(PublishingVenue::tenantId).toList();
        return repository.findLatestEventContentsByTenants(tenantIds, 500).stream()
                .map(s -> decode(json, s)).toList();
    }

    @Transactional
    public Article publish(SessionPrincipal actor, Publish request) {
        requireActor(actor);
        validateContent(request);
        Instant now = Instant.now();
        EventDetails event = prepareEvent(actor, request, now, true);
        UUID id = UuidV7.next();
        Article article = buildArticle(request, id.toString(), slug(request.title().strip(), id),
                authorName(actor), authorRole(actor, event), VIETNAM_DATE.format(now), false, event);
        repository.insertArticle(article.id(), article.slug(), now, encode(article), actor.userId(),
                event == null ? null : event.tenantId());
        if (event != null && request.notifyFollowers()) delivery.enqueue(article.id(), event.tenantId(), actor.userId());
        return article;
    }

    @Transactional
    public Article update(SessionPrincipal actor, String slug, Publish request) {
        requireActor(actor);
        // The repository locks the row before ownership and immutable venue binding are checked.
        var authorship = repository.findAuthorshipBySlug(slug)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("editorial.not_found")));
        boolean admin = actor.hasPlatformRole("ADMIN");
        boolean venueManager = authorship.tenantId() != null
                && actor.hasTenantRole(authorship.tenantId(), "MANAGER");
        boolean originalVenueAuthor = actor.userId().equals(authorship.authorUserId())
                && actor.hasTenantRole(authorship.tenantId(), "MANAGER", "STAFF");
        if (!admin && !venueManager && !originalVenueAuthor) {
            throw new ForbiddenAccessException(Messages.get("editorial.event.edit_forbidden"));
        }
        validateContent(request);
        Article previous = read(slug);
        if (previous.category().isEvent() != request.category().isEvent()
                || (previous.category().isEvent() && previous.category() != request.category())) {
            throw invalid("editorial.event.immutable_type");
        }
        if (request.category().isEvent() && (request.event() == null
                || !Objects.equals(authorship.tenantId(), request.event().tenantId()))) {
            throw invalid("editorial.event.immutable_tenant");
        }
        EventDetails event = prepareEvent(actor, request, Instant.now(), false);
        tournaments.checkEdit(previous, event);
        Article updated = buildArticle(request, previous.id(), previous.slug(), previous.authorName(),
                previous.authorRole(), previous.publishedDate(), previous.featured(), event);
        repository.updateContent(slug, encode(updated), event == null ? null : event.tenantId());
        if (previous.category() == Category.TOURNAMENT && previous.event().registration() != null
                && materialTournamentChange(previous.event(), event)) {
            delivery.enqueueUpdate(updated, event.status() == EventStatus.CANCELLED ? "CANCELLED" : "UPDATED");
        }
        return read(slug);
    }

    /** Cancel the latest stored event without resubmitting stale editorial or schedule fields. */
    @Transactional
    public Article cancel(SessionPrincipal actor, String slug) {
        requireActor(actor);
        var authorship = repository.findAuthorshipBySlug(slug)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("editorial.not_found")));
        boolean admin = actor.hasPlatformRole("ADMIN");
        boolean venueManager = authorship.tenantId() != null
                && actor.hasTenantRole(authorship.tenantId(), "MANAGER");
        boolean originalVenueAuthor = actor.userId().equals(authorship.authorUserId())
                && actor.hasTenantRole(authorship.tenantId(), "MANAGER", "STAFF");
        if (!admin && !venueManager && !originalVenueAuthor) {
            throw new ForbiddenAccessException(Messages.get("editorial.event.edit_forbidden"));
        }
        Article current = read(slug);
        EventDetails e = current.event();
        if (e == null) throw invalid("editorial.event.required");
        if (e.status() == EventStatus.CANCELLED) return current;
        EventDetails cancelledEvent = new EventDetails(e.tenantId(), e.sportName(), e.startsAt(), e.endsAt(),
                e.registrationDeadline(), e.teamA(), e.teamB(), e.format(), e.skillLevel(), e.capacity(),
                e.participationFeeVnd(), e.prizePoolVnd(), e.registrationUrl(), e.contactPhone(),
                EventStatus.CANCELLED, e.venueName(), e.venueAddress(), e.organizerName(), null, null, e.registration(), e.courtName(), e.registered());
        Article cancelled = new Article(current.id(), current.slug(), current.category(), current.categoryLabel(),
                current.title(), current.sapo(), current.authorName(), current.authorRole(), current.publishedDate(),
                current.readMinutes(), current.coverImageUrl(), current.imageCaption(), current.featured(),
                current.pullQuote(), current.keyTakeaways(), current.sections(), current.ctaLabel(),
                current.ctaTargetPage(), current.layout(), cancelledEvent);
        repository.updateContent(slug, encode(cancelled), authorship.tenantId());
        if (current.category() == Category.TOURNAMENT && e.registration() != null) {
            delivery.enqueueUpdate(cancelled, "CANCELLED");
        }
        return cancelled;
    }

    private static boolean materialTournamentChange(EventDetails before, EventDetails after) {
        return before.status() != after.status()
                || !Objects.equals(before.startsAt(), after.startsAt())
                || !Objects.equals(before.endsAt(), after.endsAt())
                || !Objects.equals(before.registrationDeadline(), after.registrationDeadline())
                || !Objects.equals(before.courtName(), after.courtName())
                || !Objects.equals(before.participationFeeVnd(), after.participationFeeVnd());
    }

    private Article buildArticle(Publish request, String id, String slug, String author, String authorRole,
                                 String publishedDate, boolean featured, EventDetails event) {
        String sapo = request.sapo().strip();
        var paragraphs = request.body().lines().map(String::strip).filter(line -> !line.isEmpty()).toList();
        String heading = clean(request.heading());
        if (heading == null) heading = Messages.get("editorial.default_heading");
        String quote = clean(request.quote());
        if (quote == null) quote = sapo;
        int words = request.body().strip().split("\\s+").length;
        Layout layout = request.layout() == null ? defaultLayout(request.category()) : request.layout();
        String image = clean(request.coverImageUrl());
        if (image == null) {
            image = request.category() == Category.MATCH ? "/images/court-football-night.jpg"
                    : request.category() == Category.TOURNAMENT ? "/images/court-pickleball-padel.jpg"
                    : "/images/sport-complex-aerial.jpg";
        }
        validateUrl(image, true);
        return new Article(id, slug, request.category(), request.category().label(), request.title().strip(), sapo,
                author, authorRole, publishedDate, Math.max(1, (words + 179) / 180), image, "", featured,
                quote, List.of(), List.of(new Section(heading, paragraphs)),
                Messages.get("editorial.default_cta"), "courts", layout, event);
    }

    private EventDetails prepareEvent(SessionPrincipal actor, Publish request, Instant now, boolean creating) {
        if (!request.category().isEvent()) {
            if (!actor.hasPlatformRole("ADMIN")) throw new ForbiddenAccessException(ErrorCode.AUTH_FORBIDDEN_PLATFORM);
            if (request.event() != null) throw invalid("editorial.event.unexpected");
            if (request.layout() != null && request.layout() != Layout.EDITORIAL) throw invalid("editorial.event.layout_invalid");
            return null;
        }
        EventInput input = request.event();
        if (input == null) throw invalid("editorial.event.required");
        if (input.tenantId() == null) throw invalid("editorial.event.tenant_required");
        if (!actor.hasPlatformRole("ADMIN") && !actor.hasTenantRole(input.tenantId(), "MANAGER", "STAFF")) {
            throw new ForbiddenAccessException(ErrorCode.AUTH_FORBIDDEN_TENANT_ACCESS);
        }
        Tenant venue = tenants.findById(input.tenantId())
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("editorial.event.tenant_required")));
        if (!"ACTIVE".equalsIgnoreCase(venue.getStatus())) throw invalid("editorial.event.tenant_inactive");
        if (request.layout() == Layout.EDITORIAL) throw invalid("editorial.event.layout_invalid");
        if (input.startsAt() == null || input.endsAt() == null || !input.endsAt().isAfter(input.startsAt())) {
            throw invalid("editorial.event.schedule_invalid");
        }
        boolean result = input.teamAScore() != null || input.teamBScore() != null;
        if (result && (request.category() != Category.MATCH || input.endsAt().isAfter(now)
                || input.status() == EventStatus.CANCELLED || !validScore(input.teamAScore()) || !validScore(input.teamBScore()))) {
            throw invalid("editorial.event.invalid_score");
        }
        if (creating && request.category() != Category.NOTICE && !result && !input.startsAt().isAfter(now)) throw invalid("editorial.event.start_future");
        if (input.registrationDeadline() != null && input.registrationDeadline().isAfter(input.startsAt())) {
            throw invalid("editorial.event.deadline_invalid");
        }
        EventStatus status = input.status() == null ? EventStatus.SCHEDULED : input.status();
        if (creating && status != EventStatus.SCHEDULED) throw invalid("editorial.event.status_invalid");
        String teamA = clean(input.teamA()), teamB = clean(input.teamB()), format = clean(input.format());
        if (request.category() == Category.MATCH
                && (teamA == null || teamB == null || teamA.equalsIgnoreCase(teamB))) {
            throw invalid("editorial.event.match_teams");
        }
        if (request.category() == Category.TOURNAMENT && format == null) throw invalid("editorial.event.tournament_format");
        if (input.capacity() != null && (input.capacity() < 1 || input.capacity() > 100000)) {
            throw invalid("editorial.event.capacity_invalid");
        }
        validateMoney(input.participationFeeVnd());
        validateMoney(input.prizePoolVnd());
        String registrationUrl = clean(input.registrationUrl()), phone = clean(input.contactPhone());
        if (registrationUrl != null) validateUrl(registrationUrl, false);
        if (phone != null && !phone.matches("[+0-9(). -]{5,30}")) throw invalid("editorial.invalid");
        if (creating && request.category() == Category.TOURNAMENT && input.registration() == null
                && registrationUrl == null && phone == null) throw invalid("editorial.entry.contact_required");
        validateText(input.sportName(), 100, true);
        validateText(teamA, 100, false);
        validateText(teamB, 100, false);
        validateText(format, 100, false);
        validateText(input.skillLevel(), 100, false);
        validateText(input.courtName(), 100, false);
        if (input.registration() != null) {
            Registration rule = input.registration();
            if (request.category() != Category.TOURNAMENT || input.capacity() == null || registrationUrl != null
                    || rule.mode() == null || rule.minPlayers() < 1 || rule.maxPlayers() > 30
                    || rule.minPlayers() > rule.maxPlayers()
                    || switch (rule.mode()) {
                        case SINGLE -> rule.minPlayers() != 1 || rule.maxPlayers() != 1;
                        case PAIR -> rule.minPlayers() != 2 || rule.maxPlayers() != 2;
                        case TEAM -> rule.minPlayers() < 2;
                    } || (creating && input.registrationDeadline() != null && !input.registrationDeadline().isAfter(now))) {
                throw invalid("editorial.entry.rules");
            }
        }
        return new EventDetails(input.tenantId(), input.sportName().strip(), input.startsAt(), input.endsAt(),
                input.registrationDeadline(), teamA, teamB, format, clean(input.skillLevel()), input.capacity(),
                input.participationFeeVnd(), input.prizePoolVnd(), registrationUrl, phone, status,
                venue.getName(), Objects.toString(venue.getAddress(), ""), venue.getName(),
                result ? input.teamAScore().intValueExact() : null, result ? input.teamBScore().intValueExact() : null,
                input.registration(), clean(input.courtName()), input.registration() == null ? null : 0);
    }

    private static boolean validScore(BigDecimal score) {
        return score != null && score.signum() >= 0 && score.compareTo(BigDecimal.valueOf(999)) <= 0
                && score.stripTrailingZeros().scale() <= 0;
    }

    private String authorName(SessionPrincipal actor) {
        return users.findById(actor.userId()).map(user -> {
            String first = Objects.toString(user.getFirstName(), "").strip();
            String last = Objects.toString(user.getLastName(), "").strip();
            return (first + " " + last).strip();
        }).filter(name -> !name.isEmpty()).orElse(Objects.toString(actor.username(), "ArenaPulse"));
    }

    private String authorRole(SessionPrincipal actor, EventDetails event) {
        if (event == null || actor.hasPlatformRole("ADMIN")) return Messages.get("editorial.default_author_role");
        return Messages.get("editorial.author_role." + (actor.hasTenantRole(event.tenantId(), "MANAGER") ? "MANAGER" : "STAFF"));
    }

    private static void requireActor(SessionPrincipal actor) {
        if (actor == null || actor.userId() == null) throw new UnauthorizedException(ErrorCode.AUTH_SESSION_REQUIRED);
    }

    private static void validateContent(Publish request) {
        if (request == null || request.category() == null) throw invalid("editorial.invalid");
        validateText(request.title(), 200, true);
        validateText(request.sapo(), 500, true);
        validateText(request.body(), 10000, true);
        validateText(request.heading(), 200, false);
        validateText(request.quote(), 400, false);
    }

    private static void validateText(String value, int max, boolean required) {
        if ((required && (value == null || value.isBlank())) || (value != null && value.length() > max)) {
            throw invalid("editorial.invalid");
        }
    }

    private static void validateMoney(BigDecimal value) {
        if (value != null && (value.signum() < 0 || value.compareTo(MAX_EVENT_MONEY) > 0
                || value.stripTrailingZeros().scale() > 0)) throw invalid("editorial.event.money_invalid");
    }

    private static void validateUrl(String value, boolean localAllowed) {
        if (value.length() > 2000 || value.codePoints().anyMatch(Character::isISOControl) || value.contains("\\")) {
            throw invalid("editorial.event.url_invalid");
        }
        try {
            URI uri = new URI(value);
            if (localAllowed && value.startsWith("/") && !value.startsWith("//")
                    && !uri.isAbsolute() && uri.getRawAuthority() == null) return;
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null) {
                throw invalid("editorial.event.url_invalid");
            }
        } catch (URISyntaxException ex) {
            throw invalid("editorial.event.url_invalid");
        }
    }

    private static String clean(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private static AppException invalid(String key) {
        return new AppException(ErrorCode.INVALID_ARGUMENT, Messages.get(key));
    }

    private static Layout defaultLayout(Category category) {
        return category == Category.MATCH ? Layout.MATCHDAY
                : category == Category.TOURNAMENT ? Layout.TOURNAMENT : category == Category.NOTICE ? Layout.SPOTLIGHT : Layout.EDITORIAL;
    }

    static String slug(String title, UUID id) {
        String unaccented = Normalizer.normalize(title.toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").replace('đ', 'd');
        String clean = unaccented.replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        if (clean.length() > 100) clean = clean.substring(0, 100).replaceAll("-$", "");
        return (clean.isEmpty() ? "bai-viet" : clean) + "-" + id;
    }

    static Article decode(ObjectMapper json, String content) {
        try {
            return json.readValue(content, Article.class);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(Messages.get("editorial.read_failed"), ex);
        }
    }

    private String encode(Article article) {
        try {
            return json.writeValueAsString(article);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(Messages.get("editorial.write_failed"), ex);
        }
    }

    public enum Category {
        YIELD_TECH, COURT_GUIDE, COMMUNITY, FINANCE_LAW, MATCH, TOURNAMENT, NOTICE;
        public String label() { return Messages.get("editorial.category." + name()); }
        public boolean isEvent() { return this == MATCH || this == TOURNAMENT || this == NOTICE; }
    }

    public enum Layout { EDITORIAL, MATCHDAY, TOURNAMENT, SPOTLIGHT }
    public enum EventStatus { SCHEDULED, CANCELLED }
    public record Section(String heading, List<String> paragraphs) {}
    public record PublishingVenue(UUID tenantId, String name, String address) {}
    public record PublishingContext(boolean canPublishEditorial, List<PublishingVenue> venues) {}

    public record Article(String id, String slug, Category category, String categoryLabel, String title,
                          String sapo, String authorName, String authorRole, String publishedDate, int readMinutes,
                          String coverImageUrl, String imageCaption, boolean featured, String pullQuote,
                          List<String> keyTakeaways, List<Section> sections, String ctaLabel, String ctaTargetPage,
                          Layout layout, EventDetails event) {
        public Article { if (layout == null) layout = defaultLayout(category); }
    }

    public record Publish(@NotNull Category category,
                          @NotBlank @Size(max = 200) String title,
                          @NotBlank @Size(max = 500) String sapo,
                          @Size(max = 200) String heading,
                          @NotBlank @Size(max = 10000) String body,
                          @Size(max = 400) String quote,
                          Layout layout,
                          @Size(max = 2000) String coverImageUrl,
                          @Valid EventInput event, boolean notifyFollowers) {}

    public enum EntryMode { SINGLE, PAIR, TEAM }
    public record Registration(@NotNull EntryMode mode, int minPlayers, int maxPlayers, @Size(max=160) String question) {}

    public record EventInput(@NotNull UUID tenantId,
                             @NotBlank @Size(max = 100) String sportName,
                             @NotNull Instant startsAt, @NotNull Instant endsAt, Instant registrationDeadline,
                             @Size(max = 100) String teamA, @Size(max = 100) String teamB,
                             @Size(max = 100) String format, @Size(max = 100) String skillLevel,
                             @Min(1) @Max(100000) Integer capacity,
                             @DecimalMin("0") @DecimalMax("1000000000000") @Digits(integer = 13, fraction = 0) BigDecimal participationFeeVnd,
                             @DecimalMin("0") @DecimalMax("1000000000000") @Digits(integer = 13, fraction = 0) BigDecimal prizePoolVnd,
                             @Size(max = 2000) String registrationUrl, @Size(max = 30) String contactPhone,
                             EventStatus status, BigDecimal teamAScore, BigDecimal teamBScore,
                             @Valid Registration registration, @Size(max=100) String courtName) {}

    public record EventDetails(UUID tenantId, String sportName, Instant startsAt, Instant endsAt,
                               Instant registrationDeadline, String teamA, String teamB, String format,
                               String skillLevel, Integer capacity, BigDecimal participationFeeVnd,
                               BigDecimal prizePoolVnd, String registrationUrl, String contactPhone,
                               EventStatus status, String venueName, String venueAddress, String organizerName,
                               Integer teamAScore, Integer teamBScore, Registration registration,
                               String courtName, Integer registered) {}
}
