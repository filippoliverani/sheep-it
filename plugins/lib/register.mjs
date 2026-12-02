// Resolves "herdr" to the node shim, and a `./name.js` imported by the
// config.js in the plugin's config dir to the same file in the mod folder
// ($SHEEP_MOD_DIR), so an unchanged mod config.js loads from there.
import { registerHooks } from "node:module";
import { realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERDR = new URL("./herdr.mjs", import.meta.url).href;

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

function fromConfigDir(parentURL) {
  const dir = process.env.HERDR_PLUGIN_CONFIG_DIR;
  if (!dir || !process.env.SHEEP_MOD_DIR || !parentURL?.startsWith("file:")) return false;
  const configDir = real(dir);
  return configDir !== null && real(dirname(fileURLToPath(parentURL))) === configDir;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "herdr") return { url: HERDR, shortCircuit: true };
    if (/^\.\/[\w.-]+\.js$/.test(specifier) && fromConfigDir(context.parentURL)) {
      return { url: pathToFileURL(resolve(process.env.SHEEP_MOD_DIR, specifier)).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
