-- Local only: Postgres runs this once, when its data directory is first made.
-- It gives the Worker its login, trainwise_worker, with a local password, before
-- any migration, so the Worker can answer /health on an empty database. Deployed,
-- the migrations make the role and alchemy.run.ts gives it its password.
CREATE ROLE trainwise_worker LOGIN NOBYPASSRLS PASSWORD 'local-only';
