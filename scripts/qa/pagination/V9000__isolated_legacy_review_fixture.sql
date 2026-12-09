-- Test harness only: the historical review HTTP test assumes at least one user exists.
-- Applied from a temporary filesystem Flyway location, never from application migrations.
INSERT INTO users (id, username, email, password_hash, first_name, last_name, status)
SELECT 'f0770000-0000-0000-0000-000000000001'::uuid,
       'cache_review_fixture', 'cache_review_fixture@test.invalid',
       'isolated-fixture-no-login', 'Cache', 'Fixture', 'ACTIVE'
WHERE NOT EXISTS (SELECT 1 FROM users);
