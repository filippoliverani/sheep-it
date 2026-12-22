// How a button that starts a slow action draws while one runs. `busy` is null or `{ id, says }`: the action (left out
// when no button starts it) and the footer's sentence, whose first word is what the working button says.
export function buttonOf(busy, id, label) {
  if (!busy) return { state: "ready", label };
  if (busy.id !== id) return { state: "blocked", label };
  return { state: "working", label: `${busy.says.split(" ")[0].replace(/…$/, "")}…` };
}
