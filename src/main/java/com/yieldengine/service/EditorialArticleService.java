package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.yieldengine.i18n.Messages;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.custom.EditorialArticleRepositoryCustom;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class EditorialArticleService {
    private static final DateTimeFormatter VIETNAM_DATE =
            DateTimeFormatter.ofPattern("dd/MM/uuuu").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    private final EditorialArticleRepositoryCustom repository;
    private final ObjectMapper json;
    private final UserRepository users;

    @Transactional(readOnly = true)
    public List<Article> list() {
        return repository.findLatestContents(100).stream().map(this::decode).toList();
    }

    @Transactional(readOnly = true)
    public Article read(String slug) {
        return repository.findContentBySlug(slug).map(this::decode)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("editorial.not_found")));
    }

    @Transactional
    public Article publish(SessionPrincipal actor, Publish request) {
        Instant now = Instant.now();
        UUID id = UuidV7.next();
        String title = request.title().strip();
        String sapo = request.sapo().strip();
        var paragraphs = request.body().lines().map(String::strip).filter(line -> !line.isEmpty()).toList();
        String heading = request.heading() == null || request.heading().isBlank()
                ? Messages.get("editorial.default_heading") : request.heading().strip();
        String quote = request.quote() == null || request.quote().isBlank() ? sapo : request.quote().strip();
        String author = users.findById(actor.userId()).map(user -> {
            String first = Objects.toString(user.getFirstName(), "").strip();
            String last = Objects.toString(user.getLastName(), "").strip();
            return (first + " " + last).strip();
        }).filter(name -> !name.isEmpty()).orElse(actor.username());
        int words = request.body().strip().split("\\s+").length;
        Article article = new Article(
                id.toString(),
                slug(title, id),
                request.category(),
                request.category().label(),
                title,
                sapo,
                author,
                Messages.get("editorial.default_author_role"),
                VIETNAM_DATE.format(now),
                Math.max(1, (words + 179) / 180),
                "/images/sport-complex-aerial.jpg",
                "",
                false,
                quote,
                List.of(),
                List.of(new Section(heading, paragraphs)),
                Messages.get("editorial.default_cta"),
                "courts"
        );
        repository.insertArticle(article.id(), article.slug(), now, encode(article));
        return article;
    }

    static String slug(String title, UUID id) {
        String unaccented = Normalizer.normalize(title.toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").replace('đ', 'd');
        String clean = unaccented.replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        if (clean.length() > 100) clean = clean.substring(0, 100).replaceAll("-$", "");
        return (clean.isEmpty() ? "bai-viet" : clean) + "-" + id;
    }

    private Article decode(String content) {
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
        YIELD_TECH,
        COURT_GUIDE,
        COMMUNITY,
        FINANCE_LAW;

        public String label() {
            return Messages.get("editorial.category." + name());
        }
    }

    public record Section(String heading, List<String> paragraphs) {}

    public record Article(
            String id,
            String slug,
            Category category,
            String categoryLabel,
            String title,
            String sapo,
            String authorName,
            String authorRole,
            String publishedDate,
            int readMinutes,
            String coverImageUrl,
            String imageCaption,
            boolean featured,
            String pullQuote,
            List<String> keyTakeaways,
            List<Section> sections,
            String ctaLabel,
            String ctaTargetPage
    ) {}

    public record Publish(
            @NotNull Category category,
            @NotBlank @Size(max = 200) String title,
            @NotBlank @Size(max = 500) String sapo,
            @Size(max = 200) String heading,
            @NotBlank @Size(max = 10000) String body,
            @Size(max = 400) String quote
    ) {}
}

