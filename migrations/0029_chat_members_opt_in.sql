-- Chat membership only for people who open Chat (docs/DATA.md §7.9). Until
-- now every synced main plan wrote `chat_members`: the sections of everyone
-- with a plan, listed and counted in their rooms and announced as joining,
-- Chat or not. From here a person's rows are kept only once they've opened
-- a room (`users.chat_opened_at`, set by the socket); before that their own
-- unread counts are worked out from their plans when asked, and stored
-- nowhere.
ALTER TABLE users ADD COLUMN chat_opened_at TEXT;

-- Anyone who has used Chat already: read a room, followed or muted one, or
-- posted. Their rows stay, with when they joined.
UPDATE users SET chat_opened_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id IN (
  SELECT user_id FROM chat_read_markers
  UNION SELECT user_id FROM chat_follows
  UNION SELECT user_id FROM chat_room_prefs
  UNION SELECT user_id FROM chat_author_courses
);

-- Everyone else's membership goes; opening Chat fills it again.
DELETE FROM chat_members
WHERE user_id NOT IN (SELECT id FROM users WHERE chat_opened_at IS NOT NULL);
