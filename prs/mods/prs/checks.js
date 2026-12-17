// The rules of a pull request's checks and of a failed Actions job's log, as plain functions with their test.
// Imports neither `herdr` nor `gpui-kit`, so its rules run under node.
import { keyOf, web } from "./details.js";

// A check's or a step's mark and the theme role it is drawn in: the checks line and the check-log pane draw the same ones.
export const MARKS = { SUCCESS: ["✓", "ansi2"], FAILURE: ["✗", "ansi1"], PENDING: ["◌", "ansi3"], SKIPPED: ["–", "dim"] };

export function checkState(c) {
  const result = (c.conclusion || c.state || "").toUpperCase();
  if (["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(result)) return "FAILURE";
  if (c.__typename === "CheckRun" ? (c.status ?? "").toUpperCase() !== "COMPLETED" : ["PENDING", "EXPECTED"].includes(result)) return "PENDING";
  return "SUCCESS";
}

// A check from the detail query: its page when that is a web address, and its Actions job id when it has a log `gh` can read.
export function checkOf(c) {
  const actions = c.__typename === "CheckRun" && c.checkSuite?.app?.slug === "github-actions" && Number.isInteger(c.databaseId);
  return { name: c.name ?? c.context ?? "check", state: checkState(c), url: web(c.detailsUrl ?? c.targetUrl), job: actions ? c.databaseId : null };
}

export const failedOf = (checks) => (checks ?? []).filter((c) => c.state === "FAILURE");

// The failed check `key` names, or the first when none has it any more, and its place among them from 1.
export function failedAt(checks, key) {
  const failed = failedOf(checks);
  const check = failed.find((c) => keyOf(c) === key) ?? failed[0] ?? null;
  return { failed, check, n: failed.indexOf(check) + 1 };
}

const STEP = { success: "SUCCESS", skipped: "SKIPPED" };

// The jobs endpoint's answer: the job's name and its steps in order, each with how it ended.
export function jobOf(body) {
  return {
    title: String(body?.name ?? ""),
    steps: (body?.steps ?? []).map((s) => ({ name: String(s.name ?? ""), state: s.conclusion == null ? "PENDING" : STEP[s.conclusion] ?? "FAILURE" })),
  };
}

const MARKERS = [["##[error]", "Error: ", "error"], ["##[warning]", "Warning: ", "warning"], ["##[group]", "", "group"]];

function lineOf(raw) {
  const columns = raw.split("\t");
  const text = (columns.length > 2 ? columns.slice(2).join("\t") : raw)
    .replace(/^\uFEFF/, "")
    .replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "")
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "");
  if (text.startsWith("##[endgroup]")) return null;
  const marker = MARKERS.find(([mark]) => text.startsWith(mark));
  return marker ? { text: marker[1] + text.slice(marker[0].length), kind: marker[2] } : { text, kind: null };
}

// `gh run view --log-failed`'s output as the lines a person reads: gh's job and step columns, the timestamp, the BOM and
// colour codes dropped, workflow markers drawn as GitHub draws them. The window is the `most` lines up to the last error
// line, since post-job cleanup follows the failure (19 lines in the probed log).
export function logOf(stdout, most = 160) {
  const raw = String(stdout ?? "").split("\n");
  if (raw.at(-1) === "") raw.pop();
  const all = raw.map(lineOf).filter(Boolean);
  const errors = all.map((l) => l.kind).lastIndexOf("error");
  const end = errors >= 0 ? errors : all.length - 1;
  const lines = all.slice(Math.max(0, end + 1 - most), end + 1);
  return { lines, total: all.length, cut: lines.length < all.length };
}

// Where a check's page is, for the button that opens it.
export function siteOf(url) {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host === "github.com" ? "GitHub" : host;
  } catch {
    return null;
  }
}
