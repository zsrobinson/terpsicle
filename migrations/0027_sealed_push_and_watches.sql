-- Migration: 0027_sealed_push_and_watches
-- Push subscriptions and seat watches sealed with each account's key
-- (docs/DATA.md §7.7, docs/decisions.md "Seal what's left").
--
-- push_subscriptions: `sealed` holds the device's endpoint and keys; for a
-- sealed row `endpoint` is the endpoint's SHA-256 (`h1.<hex>`), still
-- unique, and p256dh and auth are empty.
--
-- seat_watches: `sealed` holds the section; for a sealed row `section_key`
-- is the account's blind index of it (`i1.<base64url>`), so the primary key
-- still keeps one watch per section, and seat_alert_sends keeps the same
-- index instead of the section.
--
-- Rows from before stay readable as they are (sealed NULL) until the daily
-- job seals them, so nothing is lost while both kinds exist.
ALTER TABLE push_subscriptions ADD COLUMN sealed TEXT;
ALTER TABLE seat_watches ADD COLUMN sealed TEXT;
