// The settings: config.js over the defaults. As in limits, a missing config.js is no error: the review tool is then tuicr.

export const DEFAULTS = { review: { command: ["tuicr", "--stdout", "-w", "-r", "{base}..HEAD"], notes: ["cat", "{printed}"] } };

export const config = { review: { ...DEFAULTS.review } };

// Node names a missing module by its code; Herdr's `import()` only in words.
const missing = (e) => e?.code === "ERR_MODULE_NOT_FOUND" || /cannot resolve module `\.\/config\.js`/.test(String(e?.message ?? ""));

const isCommand = (words) => Array.isArray(words) && words.length > 0 && words.every((w) => typeof w === "string" && w !== "");

export async function configure(load = () => import("./config.js")) {
  let mine;
  try {
    mine = (await load()).default;
  } catch (e) {
    if (!missing(e)) return String(e?.message ?? e);
    mine = {};
  }
  // Taken whole: with the default `notes` under another `command`, the tab would capture a screen the tool draws.
  const review = mine?.review ?? DEFAULTS.review;
  if (!isCommand(review.command)) return 'review.command must be a command as a list of words, like ["tuicr", "-w"]';
  if (review.notes != null && !isCommand(review.notes)) return 'review.notes must be a command as a list of words, like ["cat", "{printed}"], or be left out';
  config.review = { command: review.command, notes: review.notes ?? null };
  return null;
}
