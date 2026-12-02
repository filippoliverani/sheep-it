import test from "node:test";
import assert from "node:assert/strict";
import { adf } from "./adf.js";

const text = (t, ...marks) => ({ type: "text", text: t, marks: marks.map((m) => (typeof m === "string" ? { type: m } : m)) });
const para = (...content) => ({ type: "paragraph", content });
const doc = (...content) => ({ type: "doc", content });
const item = (...content) => ({ type: "listItem", content });

test("nothing is an empty string", () => {
  assert.equal(adf(null), "");
});

test("paragraphs are separated by one blank line", () => {
  assert.equal(adf(doc(para(text("One")), para(), para(), para(text("Two")))), "One\n\nTwo");
});

test("marks become Markdown", () => {
  const link = { type: "link", attrs: { href: "https://example.com" } };
  assert.equal(adf(para(text("a", "strong"), text(" "), text("b", "em"), text(" "), text("c", "code"), text(" "), text("d", "strike"), text(" "), text("e", link))),
    "**a** *b* `c` ~~d~~ [e](https://example.com)");
});

test("a heading is one level below the ticket title", () => {
  assert.equal(adf({ type: "heading", attrs: { level: 1 }, content: [text("Steps")] }), "## Steps");
});

test("a nested list is indented under its item", () => {
  const list = { type: "bulletList", content: [
    item(para(text("one")), { type: "orderedList", content: [item(para(text("inner")))] }),
    item(para(text("two"))),
  ] };
  assert.equal(adf(list), "- one\n  1. inner\n- two");
});

test("a task list shows what is done", () => {
  const task = (state, t) => ({ type: "taskItem", attrs: { state }, content: [text(t)] });
  assert.equal(adf({ type: "taskList", content: [task("DONE", "shipped"), task("TODO", "next")] }), "- [x] shipped\n- [ ] next");
});

test("a code block keeps its language and its text untouched", () => {
  assert.equal(adf({ type: "codeBlock", attrs: { language: "sh" }, content: [{ type: "text", text: "ls *" }] }), "```sh\nls *\n```");
});

test("a table gets a header rule, and a pipe in a cell is escaped", () => {
  const cell = (t) => ({ type: "tableCell", content: [para(text(t))] });
  const row = (...cells) => ({ type: "tableRow", content: cells });
  assert.equal(adf({ type: "table", content: [row(cell("Name"), cell("Value")), row(cell("a|b"), cell("1"))] }),
    "| Name | Value |\n| --- | --- |\n| a\\|b | 1 |");
});

test("a quote and a panel are quoted line by line", () => {
  assert.equal(adf({ type: "blockquote", content: [para(text("one")), para(text("two"))] }), "> one\n> \n> two");
});

test("a mention, a card and an attachment leave a readable trace", () => {
  assert.equal(adf(para({ type: "mention", attrs: { text: "@Ada" } }, text(" "), { type: "inlineCard", attrs: { url: "https://example.com/1" } }, text(" "), { type: "media" })),
    "**@Ada** <https://example.com/1> *(attachment)*");
});

test("an unknown node still shows the text inside it", () => {
  assert.equal(adf({ type: "expand", content: [para(text("hidden")), para(text("text"))] }), "hidden\n\ntext");
});
