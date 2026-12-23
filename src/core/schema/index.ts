// The shared data contract. Prose version: docs/DATA.md. A page loads only the
// files whose schemas it uses (scripts/pure-schemas.ts), but all of what's used
// anywhere in each: what the route tree checks (search params, enums) goes in
// small files of its own (`*-url`, `*-enums`), since every page loads that.
// Three families are imported from their own files instead of here: the admin
// panel's (~/core/schema/admin), Plan's four-year doc
// (~/core/schema/four-year) and notifications (~/core/schema/notifications).
export * from "./api";
export * from "./auth";
export * from "./calendar";
export * from "./catalog";
export * from "./chat";
export * from "./chat-api";
export * from "./course-index";
export * from "./generate";
export * from "./geo";
export * from "./ics-feed";
export * from "./keys";
export * from "./local";
export * from "./moderation";
export * from "./plan-url";
export * from "./planetterp";
export * from "./prefs";
export * from "./primitives";
export * from "./problems";
export * from "./pwa";
export * from "./reactions";
export * from "./reviews";
export * from "./reviews-data";
export * from "./reviews-url";
export * from "./rows";
export * from "./schedule-url";
export * from "./seat-watches";
export * from "./security";
export * from "./settings";
export * from "./share";
export * from "./sync";
export * from "./sync-api";
export * from "./todo-api";
export * from "./transcript";
export * from "./travel";
export * from "./versions";
export * from "./wildcard";
