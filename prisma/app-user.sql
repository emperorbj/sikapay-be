-- Limits what the running app can do in the production database. Run it once, as
-- the database owner, after the first `npm run release`.
--
-- Create the user first, with a long random password that you never commit:
--   CREATE ROLE sikapay_app LOGIN PASSWORD '...';
--
-- The app's DATABASE_URL uses sikapay_app. `npm run release` uses the owner.

GRANT USAGE ON SCHEMA public, nest_outbox, nest_webhooks TO sikapay_app;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON ALL TABLES IN SCHEMA public, nest_outbox, nest_webhooks TO sikapay_app;
GRANT USAGE
  ON ALL SEQUENCES IN SCHEMA public, nest_outbox, nest_webhooks TO sikapay_app;

-- Tables that later releases add get the same permissions.
ALTER DEFAULT PRIVILEGES IN SCHEMA public, nest_outbox, nest_webhooks
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sikapay_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public, nest_outbox, nest_webhooks
  GRANT USAGE ON SEQUENCES TO sikapay_app;

-- The ledger is append-only, and the app never changes the migration history.
REVOKE UPDATE, DELETE ON ledger_entries FROM sikapay_app;
REVOKE ALL ON _prisma_migrations FROM sikapay_app;
