-- =============================================================================
-- ArenaPulse PostgreSQL Role Separation Bootstrap (Idempotent)
-- =============================================================================
-- Separates human DBA / database-inspection access from application runtime
-- access so 30-day password rotation for DBA accounts NEVER interrupts the
-- ArenaPulse backend, and application credentials support zero-downtime
-- dual-slot (A/B) rotation.
--
-- Usage (run as postgres superuser on target cluster, connected to target DB):
--   psql -v app_db='yield_engine' -f scripts/ops/postgres-rotation/bootstrap_roles.sql
--
-- Notes:
-- - Creates roles with NOLOGIN initially (or preserves existing login state)
--   until rotate_pg_password.py provisions a fresh SCRAM-SHA-256 password.
-- - Never puts plaintext passwords in SQL files.
-- =============================================================================

\if :{?app_db}
\else
  \set app_db 'yield_engine'
\endif

SELECT format('Bootstrapping roles for application database: %I', :'app_db') AS info;

-- 1. Human DBA read-only viewer role: can inspect all databases (\l / pg_database),
--    monitor server stats, and read data across databases without write/DDL privileges.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'arenapulse_dba_viewer') THEN
        CREATE ROLE arenapulse_dba_viewer
            NOLOGIN
            NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION
            CONNECTION LIMIT 10;
    END IF;
END
$$;

GRANT pg_read_all_data TO arenapulse_dba_viewer;
GRANT pg_read_all_stats TO arenapulse_dba_viewer;
GRANT pg_monitor TO arenapulse_dba_viewer;

-- 2. Human DBA operations admin role: inspects all databases, manages backups,
--    and administers non-superuser roles/databases without holding SUPERUSER.
--    (Keep built-in `postgres` superuser strictly for local OS/socket break-glass.)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'arenapulse_dba_admin') THEN
        CREATE ROLE arenapulse_dba_admin
            NOLOGIN
            NOSUPERUSER CREATEDB CREATEROLE INHERIT NOREPLICATION
            CONNECTION LIMIT 10;
    END IF;
END
$$;

GRANT pg_read_all_data TO arenapulse_dba_admin;
GRANT pg_write_all_data TO arenapulse_dba_admin;
GRANT pg_monitor TO arenapulse_dba_admin;

-- 3. Shared application group role (non-login) owning least-privilege grants
--    for the application database so dual-slot runtime users (_a / _b) inherit
--    identical permissions seamlessly during rotation.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'arenapulse_app_role') THEN
        CREATE ROLE arenapulse_app_role
            NOLOGIN
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'arenapulse_app_a') THEN
        CREATE ROLE arenapulse_app_a
            NOLOGIN
            NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION
            CONNECTION LIMIT 60;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'arenapulse_app_b') THEN
        CREATE ROLE arenapulse_app_b
            NOLOGIN
            NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOREPLICATION
            CONNECTION LIMIT 60;
    END IF;
END
$$;

GRANT arenapulse_app_role TO arenapulse_app_a;
GRANT arenapulse_app_role TO arenapulse_app_b;

-- 4. Grant database-level CONNECT on all non-template databases to DBA roles
--    (so DBA accounts can list & inspect every database on the cluster).
DO $$
DECLARE
    db_rec RECORD;
BEGIN
    FOR db_rec IN
        SELECT datname FROM pg_database WHERE datistemplate = false
    LOOP
        EXECUTE format('GRANT CONNECT ON DATABASE %I TO arenapulse_dba_viewer', db_rec.datname);
        EXECUTE format('GRANT CONNECT ON DATABASE %I TO arenapulse_dba_admin', db_rec.datname);
    END LOOP;
END
$$;

-- 5. Least-privilege grants for application group role on the application DB only.
SELECT format('GRANT CONNECT ON DATABASE %I TO arenapulse_app_role;', :'app_db') \gexec

GRANT USAGE, CREATE ON SCHEMA public TO arenapulse_app_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO arenapulse_app_role;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO arenapulse_app_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO arenapulse_app_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO arenapulse_app_role;

-- Summary check
SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolvaliduntil
FROM pg_roles
WHERE rolname IN (
    'arenapulse_dba_admin',
    'arenapulse_dba_viewer',
    'arenapulse_app_role',
    'arenapulse_app_a',
    'arenapulse_app_b'
)
ORDER BY rolname;
