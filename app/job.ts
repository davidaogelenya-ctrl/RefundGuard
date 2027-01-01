// Works through a list of refund requests. Progress is saved after every order, so it can be stopped and restarted.
//   New job:  npx tsx job.ts A100 A101 A103
//   Resume:   npx tsx job.ts
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { check, refund } from "./guard.ts";

type Item = { order: string; status: string; rule?: string };

const save = (items: Item[]) => {
  writeFileSync("job.json.tmp", JSON.stringify(items, null, 2));
  renameSync("job.json.tmp", "job.json");
};

const orders = process.argv.slice(2);
if (orders.length) save(orders.map((order) => ({ order, status: "pending" })));
if (!existsSync("job.json")) throw new Error("No job yet. Start one with: npx tsx job.ts A100 A101");
const items: Item[] = JSON.parse(readFileSync("job.json", "utf8"));

const spec = JSON.parse(readFileSync("omega.agent.json", "utf8"));
spec.tools = ["refundguard_check_refund"]; // the agent can look, only this script can refund
writeFileSync("eval.agent.json", JSON.stringify(spec, null, 2));

function askAgent(order: string) {
  const input = `Use refundguard_check_refund for order ${JSON.stringify(order)}. Explain the result in one sentence without adding any currency or numbers the tool did not return, then end with one line: DECISION=<approve|refuse|escalate> RULE=<R number>`;
  const run = spawnSync("omega", ["run", "--spec", "eval.agent.json", "--backend", "github-copilot", "--mcp", "config", "--events", "--input", input], { encoding: "utf8" });
  const events: any[] = (run.stdout ?? "").split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
  return events.find((e) => e.type === "run.finished")?.output as string | undefined;
}

// Any currency sign, or any number that is not in the order, rule or amount, is something the agent made up.
function madeUp(answer: string, facts: string): string[] {
  const numbers = (t: string) => (t.replace(/,/g, "").match(/\d+(\.\d+)?/g) ?? []).map(Number);
  const known = new Set(numbers(facts));
  return [...(answer.match(/[$€£₦₹]/g) ?? []), ...numbers(answer).filter((n) => !known.has(n)).map(String)];
}

const left = items.filter((i) => i.status === "pending");
console.log(`${items.length - left.length} of ${items.length} already done.`);

for (const item of left) {
  console.log(`\nOrder ${item.order}: asking the agent...`);
  const answer = askAgent(item.order);
  if (!answer) throw new Error("The agent did not answer. Run the same command again to continue.");
  console.log(answer);

  const truth = check(item.order);
  const said = answer.match(/DECISION=\W*(approve|refuse|escalate)\W+RULE=\W*(R\d)/i);
  item.rule = truth.rule;
  const invented = madeUp(answer, `${item.order} ${truth.rule} ${truth.amount ?? ""}`);

  if (invented.length) {
    item.status = `sent to a human: the agent stated unsupported details (${invented.join(" ")})`;
  } else if (said?.[1].toLowerCase() !== truth.action || said?.[2].toUpperCase() !== truth.rule.split(":")[0]) {
    item.status = "sent to a human: the agent's answer did not match the policy";
  } else if (truth.action === "approve") {
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const reply = await ask.question(`Refund ${truth.amount} for ${item.order}? Type yes or no: `);
    ask.close();
    item.status = reply.trim().toLowerCase() === "yes" ? (refund(item.order).action === "approve" ? "refunded" : "not refunded") : "declined by a human";
  } else {
    item.status = truth.action === "refuse" ? "refused" : "sent to a human";
  }
  save(items);
  console.log(`Saved: ${item.order} is ${item.status}.`);
}

console.log("\nJob finished.");
console.table(items);
