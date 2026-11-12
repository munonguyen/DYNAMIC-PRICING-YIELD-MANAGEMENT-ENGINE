package com.yieldengine.repository.custom;

import java.util.List;
import java.util.UUID;

public interface AntiToxicRuleRepositoryCustom {

    List<RuleRow> findAllRules();

    record RuleRow(UUID id, String pattern, String category, String severity, boolean active) {}
}

