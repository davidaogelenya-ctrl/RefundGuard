import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { check, refund } from "./guard.ts";

const ledger = fileURLToPath(new URL("./ledger.json", import.meta.url));
const send = (msg: object) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");

createInterface({ input: process.stdin }).on("line", (line) => {
  let req: any;
  try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;
  if (id === undefined) return; // notifications need no reply

  if (method === "initialize") {
    send({ id, result: { protocolVersion: params?.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "refundguard", version: "1.0.0" } } });
  } else if (method === "ping") {
    send({ id, result: {} });
  } else if (method === "tools/list") {
    send({ id, result: { tools: [{
      name: "process_refund",
      description: "Apply the shop's refund policy to one order. Returns approve, refuse or escalate, with the rule used. Only report what this tool returns.",
      inputSchema: { type: "object", properties: { orderId: { type: "string" } }, required: ["orderId"], additionalProperties: false },
    }, {
      name: "check_refund",
      description: "Read only. Says what the refund policy decides for one order, without refunding anything.",
      inputSchema: { type: "object", properties: { orderId: { type: "string" } }, required: ["orderId"], additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false },
    }] } });
  } else if (method === "tools/call" && params?.name === "process_refund") {
    const result = refund(String(params.arguments?.orderId ?? ""), ledger);
    send({ id, result: { content: [{ type: "text", text: JSON.stringify(result) }] } });
  } else if (method === "tools/call" && params?.name === "check_refund") {
    const result = check(String(params.arguments?.orderId ?? ""), ledger);
    send({ id, result: { content: [{ type: "text", text: JSON.stringify(result) }] } });
  } else {
    send({ id, error: { code: -32601, message: "Method not found" } });
  }
});
