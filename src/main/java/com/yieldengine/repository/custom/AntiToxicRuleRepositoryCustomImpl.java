package com.yieldengine.repository.custom;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class AntiToxicRuleRepositoryCustomImpl implements AntiToxicRuleRepositoryCustom {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<RuleRow> findAllRules() {
        return jdbcTemplate.query("""
                SELECT id, pattern, category, severity, active
                FROM toxic_keyword_rules
                ORDER BY active DESC, severity ASC, pattern ASC
                """, (rs, row) -> new RuleRow(
                rs.getObject("id", UUID.class),
                rs.getString("pattern"),
                rs.getString("category"),
                rs.getString("severity"),
                rs.getBoolean("active")
        ));
    }
}

