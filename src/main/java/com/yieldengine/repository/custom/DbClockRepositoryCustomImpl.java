package com.yieldengine.repository.custom;

import com.yieldengine.utils.DbClockUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.Instant;

@Repository
@RequiredArgsConstructor
public class DbClockRepositoryCustomImpl implements DbClockRepositoryCustom {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public Instant now() {
        return DbClockUtils.now(jdbcTemplate);
    }
}

