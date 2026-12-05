-- ELMS deadlines and imported calendar items, sealed with each account's
-- key (docs/DATA.md §7.12; "Seal what's left with each account's key" in
-- docs/decisions.md). A sealed row keeps `title` empty and the course,
-- section and link columns null; their values are in `sealed`.
--
-- sealed:     JSON {title, courseLabel, courseCode, sectionCode, link},
--             sealed with the account's key, bound to the row's uid.
-- digest:     the account's blind index of that JSON, so a refresh writes
--             only rows that changed (a sealed value differs every time).
-- assignment: the account's blind index of the link's `#assignment_<id>`,
--             or '' without one, so a done mark follows an assignment whose
--             UID changed.
-- Rows from before stay readable as they are; the next refresh of their
-- feed, or the daily job, seals them in place.
ALTER TABLE todo_items ADD COLUMN sealed TEXT;
ALTER TABLE todo_items ADD COLUMN digest TEXT;
ALTER TABLE todo_items ADD COLUMN assignment TEXT;
