// GitHub issues as tickets, without running anything: github.js asks, this file words the questions and reads the answers.

export const SEARCH = "is:issue is:open assignee:@me archived:false sort:updated-desc";

export const LIST = `query($search:String!){found:search(query:$search,type:ISSUE,first:50){nodes{...on Issue{number title state repository{nameWithOwner} issueType{name}}}}}`;

export const ISSUE = `query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issue(number:$number){body comments(last:50){totalCount nodes{author{login} createdAt body}}}}}`;

export const STATUSES = ["Open", "Closed"];

// The `gh issue` command that moves an issue to a status, null when none does.
export const moveOf = (status) => ({ Closed: "close", Open: "reopen" })[status] ?? null;

export function ticketsOf(answer) {
  if (!answer.data) throw new Error(`gh: ${answer.errors?.[0]?.message ?? "no data in the answer"}`);
  // A search of type ISSUE also finds pull requests, which come back as empty nodes.
  return answer.data.found.nodes.filter((n) => n.number).map((n) => ({
    key: `${n.repository.nameWithOwner}#${n.number}`,
    summary: n.title,
    status: n.state === "CLOSED" ? "Closed" : "Open",
    stage: n.state === "CLOSED" ? "done" : "todo",
    type: n.issueType?.name ?? "",
    priority: "",
    project: n.repository.nameWithOwner,
  }));
}

export function partsOf(answer) {
  const issue = answer.data?.repository?.issue;
  if (!issue) throw new Error("gh: no such issue");
  return {
    description: issue.body ?? "",
    comments: issue.comments.nodes.map((c) => ({ author: c.author?.login, at: c.createdAt, body: c.body })),
    total: issue.comments.totalCount,
    who: "GitHub",
  };
}

export function keyParts(key) {
  const [, owner, name, number] = /^([\w.-]+)\/([\w.-]+)#(\d+)$/.exec(key) ?? [];
  if (!number) throw new Error(`not an issue key: ${key}`);
  return { owner, name, number: Number(number) };
}

export function urlOf(key) {
  const { owner, name, number } = keyParts(key);
  return `https://github.com/${owner}/${name}/issues/${number}`;
}
