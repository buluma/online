import test from "node:test";
import assert from "node:assert/strict";

import { escAttr, escHtml } from "../src/escape.js";

// Incident titles come from provider status pages via status.json and end up
// in innerHTML, so markup in them must render as text.
const payload = '<img src=x onerror="alert(1)">';

test("escHtml neutralizes markup in text", () => {
  assert.equal(
    escHtml(payload),
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
  );
});

test("escHtml escapes ampersands first and single quotes", () => {
  assert.equal(escHtml("a & b's &lt;"), "a &amp; b&#39;s &amp;lt;");
});

test("escHtml keeps falsy values as text", () => {
  assert.equal(escHtml(0), "0");
  assert.equal(escHtml(undefined), "");
  assert.equal(escHtml(null), "");
});

test("escAttr keeps a value inside a double-quoted attribute", () => {
  assert.equal(escAttr('x" onmouseover="alert(1)'), "x&quot; onmouseover=&quot;alert(1)");
  assert.equal(escAttr(payload), "&lt;img src=x onerror=&quot;alert(1)&quot;>");
});
