import test from "node:test";
import assert from "node:assert/strict";
import { langOf, langNamed, tokens, hunkRows, segments } from "./code.js";

const kinds = (text, lang) => tokens(text, lang).filter((t) => t.kind).map((t) => [t.text, t.kind]);

test("a path's language comes from its extension or its name", () => {
  assert.equal(langOf("app/models/order.rb"), "ruby");
  assert.equal(langOf("Gemfile"), "ruby");
  assert.equal(langOf("src/cart.test.tsx"), "js");
  assert.equal(langOf("config/deploy.yml"), "yaml");
  assert.equal(langOf("infra/main.tf"), "hcl");
  assert.equal(langOf("bin/setup.sh"), "shell");
  assert.equal(langOf("LICENSE"), null);
  assert.equal(langOf("logo.png"), null);
});

test("tokens always add up to the line", () => {
  for (const [line, lang] of [["  order = Order.find_by(id: 1) # why", "ruby"], ["const a = `x ${b}`; // c", "js"], ["anything at all", null], ["", "ruby"]]) {
    assert.equal(tokens(line, lang).map((t) => t.text).join(""), line);
  }
});

test("a line of an unknown language is one plain token", () => {
  assert.deepEqual(tokens("if x then y", null), [{ text: "if x then y", kind: null }]);
});

test("ruby: keywords, constants, symbols, strings, numbers and comments", () => {
  assert.deepEqual(kinds('  return Order.find_by(id: 42, state: :paid) unless "a#b" # note', "ruby"), [
    ["return", "keyword"], ["Order", "constant"], ["42", "number"], [":paid", "constant"], ["unless", "keyword"], ['"a#b"', "string"], ["# note", "comment"],
  ]);
});

test("a word that only contains a keyword is not one", () => {
  assert.deepEqual(kinds("endpoint = define_method", "ruby"), []);
});

test("js: both comment forms, template strings and literals", () => {
  assert.deepEqual(kinds("const a = `x ${b}` /* c */ + null; // d", "js"), [
    ["const", "keyword"], ["`x ${b}`", "string"], ["/* c */", "comment"], ["null", "constant"], ["// d", "comment"],
  ]);
});

test("a string left open by the end of the line is still a string", () => {
  assert.deepEqual(kinds('puts "half', "ruby"), [['"half', "string"]]);
});

test("yaml: the key is marked, the value keeps its own kind", () => {
  assert.deepEqual(kinds("  retries: 3 # times", "yaml"), [["retries", "keyword"], ["3", "number"], ["# times", "comment"]]);
});

const HUNK = [
  "@@ -40,6 +40,7 @@ class Order",
  "   def paid?",
  "-    state == 'paid'",
  "+    state == :paid",
  "+    # and settled",
  "   end",
  "\\ No newline at end of file",
].join("\n");

test("hunk rows carry the line numbers of both sides", () => {
  assert.deepEqual(hunkRows(HUNK, 10), [
    { kind: " ", old: 40, new: 40, text: "  def paid?" },
    { kind: "-", old: 41, new: null, text: "    state == 'paid'" },
    { kind: "+", old: null, new: 41, text: "    state == :paid" },
    { kind: "+", old: null, new: 42, text: "    # and settled" },
    { kind: " ", old: 42, new: 43, text: "  end" },
  ]);
});

test("only the last lines of a hunk are kept: the comment is on the last one", () => {
  assert.deepEqual(hunkRows(HUNK, 2).map((r) => r.text), ["    # and settled", "  end"]);
});

test("a tab is padded to the next 4-column stop", () => {
  assert.equal(hunkRows("@@ -1 +1 @@\n+\tif x\t{", 4)[0].text, "    if x    {");
});

test("no hunk, no rows", () => {
  assert.deepEqual(hunkRows(null), []);
  assert.deepEqual(hunkRows(""), []);
});

test("a fence's language is read from its name, an extension or an alias", () => {
  assert.equal(langNamed("rb"), "ruby");
  assert.equal(langNamed("Ruby"), "ruby");
  assert.equal(langNamed("typescript title=x"), "js");
  assert.equal(langNamed("bash"), "shell");
  assert.equal(langNamed("terraform"), "hcl");
  assert.equal(langNamed("suggestion"), null);
  assert.equal(langNamed(""), null);
});

test("Markdown is split into prose and its fenced code", () => {
  const md = ["WDYT of this?", "", "```rb", "# Save path.", "def perform(product)", "```", "", "And then:", "~~~", "plain", "~~~"].join("\n");
  assert.deepEqual(segments(md), [
    { kind: "text", text: "WDYT of this?\n" },
    { kind: "code", info: "rb", lines: ["# Save path.", "def perform(product)"] },
    { kind: "text", text: "\nAnd then:" },
    { kind: "code", info: "", lines: ["plain"] },
  ]);
});

test("Markdown without a fence is one piece of prose", () => {
  assert.deepEqual(segments("Just `inline` code."), [{ kind: "text", text: "Just `inline` code." }]);
  assert.deepEqual(segments(""), []);
  assert.deepEqual(segments(null), []);
});

test("a fence left open runs to the end, and its indent is taken off the code", () => {
  assert.deepEqual(segments("  ```js\n  const a = 1;\n    b();"), [{ kind: "code", info: "js", lines: ["const a = 1;", "  b();"] }]);
});

test("a shorter or different fence inside a block does not close it", () => {
  assert.deepEqual(segments("````md\n```rb\nx\n```\n````"), [{ kind: "code", info: "md", lines: ["```rb", "x", "```"] }]);
});

test("a fence inside a quote or a list stays prose", () => {
  const md = "> ```rb\n> x\n> ```";
  assert.deepEqual(segments(md), [{ kind: "text", text: md }]);
});
