// Runs the agent, then sends what happened to Future AGI as a trace.
import { spawnSync } from "node:child_process";
import { context, trace, diag, DiagConsoleLogger, DiagLogLevel, SpanStatusCode } from "@opentelemetry/api";
import { register, ProjectType } from "@traceai/fi-core";

const input = process.argv[2];
if (!input) throw new Error('Usage: npx tsx trace.ts "your request"');
if (!process.env.FI_API_KEY || !process.env.FI_SECRET_KEY) throw new Error("Set FI_API_KEY and FI_SECRET_KEY first");

// The agent does not need the Future AGI keys, so they are not passed to it.
const { FI_API_KEY, FI_SECRET_KEY, ...agentEnv } = process.env;
const run = spawnSync("omega", ["run", "--spec", "omega.agent.json", "--backend", "github-copilot", "--mcp", "config", "--review", "--events", "--input", input], { encoding: "utf8", env: agentEnv });
process.stderr.write(run.stderr ?? "");
const events: any[] = (run.stdout ?? "").split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
const done = events.find((e) => e.type === "run.finished");
if (!done) throw new Error("The agent run did not finish, so nothing was sent");

diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.ERROR);
const provider = register({ projectName: "refundguard", projectType: ProjectType.OBSERVE });
const tracer = provider.getTracer("refundguard");
const text = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v ?? null));
const kind = (k: string) => ({ "fi.span.kind": k, "gen_ai.span.kind": k });

const root = tracer.startSpan("refundguard.run", { startTime: new Date(events[0].at), attributes: { ...kind("AGENT"), "input.value": input } });
const parent = trace.setSpan(context.active(), root);
const started = new Map<string, any>();

for (const e of events) {
  if (e.type === "tool.started") started.set(e.call_id, e);
  if (e.type !== "tool.finished") continue;
  const begin = started.get(e.call_id);
  const span = tracer.startSpan(e.name, { startTime: new Date(begin?.at ?? e.at), attributes: { ...kind("TOOL"), "tool.name": e.name, "input.value": text(begin?.input), "output.value": text(e.output ?? e.reason ?? "tool did not run") } }, parent);
  if (!e.ok) span.setStatus({ code: SpanStatusCode.ERROR, message: e.reason ?? "tool did not run" });
  span.end(new Date(e.at));
}

const usage = events.find((e) => e.type === "turn.completed")?.usage;
if (usage) root.setAttributes({ "gen_ai.usage.input_tokens": usage.inputTokens, "gen_ai.usage.output_tokens": usage.outputTokens });
root.setAttribute("output.value", text(done.output ?? done.error));
root.end(new Date(done.at));
await provider.shutdown();
console.log("\nAgent: " + text(done.output ?? done.error));
console.log("Trace handed to Future AGI. Check Observe > refundguard.");
