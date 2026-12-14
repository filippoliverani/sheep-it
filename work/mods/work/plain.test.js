import test from "node:test";
import assert from "node:assert/strict";
import { html } from "./plain.js";

test("text is shown as written, not read as HTML", () => {
  assert.equal(html("Fix Array<T> & co"), "Fix Array&lt;T&gt; &amp; co");
});

test("a run of spaces keeps its width instead of collapsing to one", () => {
  assert.equal(html("Acme  ·  Bug"), "Acme &nbsp;· &nbsp;Bug");
});
