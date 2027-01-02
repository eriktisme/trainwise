-- Local only: lets the Workers answer /health before a test has migrated its database.
CREATE ROLE trainwise_worker LOGIN NOBYPASSRLS PASSWORD 'local-only';
CREATE ROLE trainwise_jobs_worker LOGIN NOBYPASSRLS NOINHERIT PASSWORD 'local-only';
CREATE ROLE trainwise_console LOGIN NOBYPASSRLS NOINHERIT PASSWORD 'local-only';
CREATE ROLE trainwise_console_health LOGIN NOBYPASSRLS NOINHERIT PASSWORD 'local-only';
CREATE ROLE trainwise_support LOGIN NOBYPASSRLS NOINHERIT PASSWORD 'local-only';
CREATE ROLE trainwise_console_tickets LOGIN NOBYPASSRLS NOINHERIT PASSWORD 'local-only';
