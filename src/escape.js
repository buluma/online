// status.json carries provider-written text (incident titles) and is built into
// HTML strings, so every data-derived value is escaped before it reaches innerHTML.

/** Escapes a value for a double-quoted HTML attribute. */
export function escAttr(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

/** Escapes a value for HTML text content. */
export function escHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
