/* URL rules for anything a report puts into an attribute. Tiny on purpose: LineRow imports it on every page. */

/** A link the page may render as <a href>: http(s) only. */
export const isWebUrl = (u: unknown): boolean => typeof u === "string" && /^https?:\/\/[^\s]+$/i.test(u);
/** A source the page shows: a web URL, or "rpc:<method>" for a chain read (shown as text, never as a link). */
export const isSourceUrl = (u: unknown): boolean => isWebUrl(u) || (typeof u === "string" && /^rpc:[A-Za-z0-9_:.]{1,80}$/.test(u));
