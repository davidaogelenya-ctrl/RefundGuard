import { test } from "node:test";
import assert from "node:assert";
import { rmSync } from "node:fs";
import { decide, refund } from "./guard.ts";

const today = new Date("2026-12-29");

test("policy decisions", () => {
  const expected = { A100: "approve", A101: "refuse", A102: "refuse", A103: "escalate", A104: "escalate", FAKE: "escalate" };
  for (const [id, action] of Object.entries(expected)) assert.equal(decide(id, today).action, action, id);
});

test("never refunds twice", () => {
  rmSync("test-ledger.json", { force: true });
  assert.equal(refund("A100", "test-ledger.json", today).action, "approve");
  assert.equal(refund("A100", "test-ledger.json", today).action, "refuse");
  rmSync("test-ledger.json");
});
