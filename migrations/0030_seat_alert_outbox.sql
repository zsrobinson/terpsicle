-- Migration: 0030_seat_alert_outbox
-- Seat alerts become an outbox (docs/DATA.md §7.1, "Delivery"). The seats
-- cron writes one row per section alert, in the same D1 batch that marks the
-- watch notified, and only then delivers: the inbox and push, and the email
-- when the person has seat emails on. A delivery that fails is retried with
-- backoff by the every-5-minutes cron until it's sent, the seats are gone or
-- it gives up; nothing is lost between the decision and the send.
--
-- status: pending (decided, not yet delivered), sent, retry (failed, tried
-- again at next_attempt_at), dead (gave up: a permanent error or too many
-- tries), expired (the seats filled again before a retry), dropped (the watch
-- or the account went first). 'failed' is kept for rows from before.
-- channel: email (the inbox, push and an email), app (the inbox and push;
-- seat emails were off). error_code is Email Service's code, never a message
-- or an address.
--
-- SQLite can't change a CHECK, so the table is rebuilt; its rows are a week
-- of send records at most (pruneSends).

CREATE TABLE seat_alert_sends_next (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  term_id          TEXT NOT NULL,
  section_key      TEXT NOT NULL,          -- the watch's blind index (0027)
  channel          TEXT NOT NULL CHECK (channel IN ('email', 'app')),
  dedupe_key       TEXT NOT NULL UNIQUE,
  status           TEXT NOT NULL CHECK (
    status IN ('pending', 'sent', 'retry', 'failed', 'dead', 'expired', 'dropped')
  ),
  provider_id      TEXT,                   -- Email Service message id
  sent_at          TEXT NOT NULL,          -- when the alert was decided (ISO UTC)
  batch_key        TEXT,                   -- one person's seats run: seat-open:<user>:<term>:<snapshot>
  attempts         INTEGER NOT NULL DEFAULT 0,
  next_attempt_at  TEXT,
  error_code       TEXT
);

INSERT INTO seat_alert_sends_next
  (id, user_id, term_id, section_key, channel, dedupe_key, status, provider_id, sent_at, attempts)
SELECT id, user_id, term_id, section_key, channel, dedupe_key, status, provider_id, sent_at, 1
FROM seat_alert_sends;

DROP TABLE seat_alert_sends;
ALTER TABLE seat_alert_sends_next RENAME TO seat_alert_sends;

CREATE INDEX seat_alert_sends_by_user ON seat_alert_sends (user_id, sent_at);
-- The retry pass: what's due, oldest first.
CREATE INDEX seat_alert_sends_due ON seat_alert_sends (status, next_attempt_at);
