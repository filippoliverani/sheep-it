import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const register = new URL("./register.mjs", import.meta.url).href;

test("a config.js in another folder imports herdr and ./jira.js", async () => {
  const root = await mkdtemp(join(tmpdir(), "sheep-it-register-"));
  await mkdir(join(root, "mod"));
  await mkdir(join(root, "config"));
  await symlink(join(root, "config"), join(root, "linked-config"));
  await writeFile(join(root, "mod", "jira.js"), 'export const jira = "jira from the mod";\n');
  await writeFile(join(root, "config", "config.js"), [
    'import { exec } from "herdr";',
    'import { jira } from "./jira.js";',
    "export default { says: `${jira}, exec is a ${typeof exec}` };",
    "",
  ].join("\n"));
  await writeFile(join(root, "main.mjs"), [
    'import { pathToFileURL } from "node:url";',
    'const config = await import(pathToFileURL(`${process.env.HERDR_PLUGIN_CONFIG_DIR}/config.js`).href);',
    "console.log(config.default.says);",
    "",
  ].join("\n"));

  const { stdout } = await promisify(execFile)(process.execPath, ["--import", register, join(root, "main.mjs")], {
    env: { ...process.env, HERDR_PLUGIN_CONFIG_DIR: join(root, "linked-config"), SHEEP_MOD_DIR: join(root, "mod") },
  });

  assert.equal(stdout, "jira from the mod, exec is a function\n");
});
