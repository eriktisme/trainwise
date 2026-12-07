-- Local only: lets the Worker answer /health before a test has migrated its database.
CREATE ROLE trainwise_worker LOGIN NOBYPASSRLS PASSWORD 'local-only';
