// The browser's typed client for /api/* (with the other files here, the only
// server modules UI code may import).
//
// `api` is a namespace, not an object: a page that calls `api.auth` loads the
// account's schemas and no other area's. Handing the whole of it to something
// (`const client = api`) loads every area, so pass the areas it needs.
export * as api from "./api-areas";
export * from "./call";
