import { exec } from "herdr";
import { ticketMd } from "./comments.js";
import { SEARCH, LIST, ISSUE, STATUSES, ticketsOf, partsOf, moveOf, keyParts, urlOf } from "./issues.js";

async function gh(...args) {
  const r = await exec("gh", args, { timeout: 60000 }).catch((e) => { throw new Error(`gh: ${e?.message ?? e}`); });
  if (r.code !== 0) throw new Error(`gh: ${(r.stderr || r.stdout).trim().split("\n")[0]}`);
  return r.stdout;
}

const graphql = async (query, ...fields) => JSON.parse(await gh("api", "graphql", "-f", `query=${query}`, ...fields));

export function github({ search = SEARCH, startTask } = {}) {
  return {
    name: "GitHub",
    icon: "mods/work/logo-github.svg",
    async tickets() {
      return ticketsOf(await graphql(LIST, "-f", `search=${search}`));
    },
    projects: async (keys) => keys.map((key) => ({ key, name: key, statuses: STATUSES })),
    async parts(key) {
      const { owner, name, number } = keyParts(key);
      return partsOf(await graphql(ISSUE, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${number}`));
    },
    async detail(key) {
      return ticketMd(await this.parts(key));
    },
    async transition(key, status) {
      const move = moveOf(status);
      if (!move) throw new Error(`an issue has no status ${status}`);
      const { owner, name, number } = keyParts(key);
      await gh("issue", move, String(number), "-R", `${owner}/${name}`);
    },
    url: urlOf,
    startTask,
  };
}
