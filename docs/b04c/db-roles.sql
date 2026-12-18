-- B04C least-privilege roles. Run once by the DATABASE OWNER (Neon: the default owner role) after the baseline migration.
--   migrator : owns the schema, runs `payload migrate`. Used only by deploy/migration jobs. Never by the running app.
--   satsuki_app : what the running app connects as. Data access only: no DDL, no TRUNCATE, no role/ownership changes.
-- Replace the password placeholder; never commit a real one.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'satsuki_app') THEN
    CREATE ROLE satsuki_app LOGIN PASSWORD 'CHANGE_ME' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO satsuki_app;                 -- not CREATE: the app cannot create tables
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO satsuki_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO satsuki_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO satsuki_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO satsuki_app;

-- Append-only history: the app may only read and add. (Triggers installed at boot also refuse UPDATE/DELETE; this is the second wall.)
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log, role_config_versions FROM satsuki_app;
-- Payload's own migration bookkeeping is the migrator's, not the app's.
REVOKE INSERT, UPDATE, DELETE ON payload_migrations FROM satsuki_app;

-- Append-only triggers, installed by the OWNER here (the app role cannot create functions/triggers). The app's boot check
-- only verifies they exist. Same objects the app would otherwise create itself in development.
CREATE OR REPLACE FUNCTION satsuki_append_only() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION '% is append-only', TG_ARGV[0]; END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS audit_log_no_update ON audit_log;
DROP TRIGGER IF EXISTS audit_log_no_delete ON audit_log;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log FOR EACH ROW EXECUTE FUNCTION satsuki_append_only('audit log');
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION satsuki_append_only('audit log');
DROP TRIGGER IF EXISTS role_config_versions_no_update ON role_config_versions;
DROP TRIGGER IF EXISTS role_config_versions_no_delete ON role_config_versions;
CREATE TRIGGER role_config_versions_no_update BEFORE UPDATE ON role_config_versions FOR EACH ROW EXECUTE FUNCTION satsuki_append_only('role history');
CREATE TRIGGER role_config_versions_no_delete BEFORE DELETE ON role_config_versions FOR EACH ROW EXECUTE FUNCTION satsuki_append_only('role history');
