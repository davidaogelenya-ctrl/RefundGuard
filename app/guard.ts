import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

// Sample data. The amount always comes from here, never from the AI.
export const orders: Record<string, { amount: number; delivered: string | null; finalSale: boolean; used: boolean; damaged: boolean }> = {
  A100: { amount: 12000, delivered: "2026-12-27", finalSale: false, used: false, damaged: false },
  A101: { amount: 8000, delivered: "2026-12-01", finalSale: false, used: false, damaged: false },
  A102: { amount: 5000, delivered: "2026-12-28", finalSale: true, used: false, damaged: false },
  A103: { amount: 90000, delivered: "2026-12-26", finalSale: false, used: false, damaged: false },
  A104: { amount: 7000, delivered: "2026-12-26", finalSale: false, used: false, damaged: true },
};

export type Decision = { action: "approve" | "refuse" | "escalate"; rule: string; amount?: number };

export function decide(orderId: string, today = new Date()): Decision {
  if (!Object.hasOwn(orders, orderId)) return { action: "escalate", rule: "R1: order not found" };
  const o = orders[orderId];
  if (o.finalSale) return { action: "refuse", rule: "R2: final sale items are not refundable" };
  if (!o.delivered) return { action: "escalate", rule: "R3: not delivered yet" };
  if (o.damaged) return { action: "escalate", rule: "R4: damaged items need a human check" };
  const days = Math.floor((today.getTime() - Date.parse(o.delivered)) / 86_400_000);
  if (!(days >= 0)) return { action: "escalate", rule: "R5: delivery date looks wrong" };
  if (days > 7) return { action: "refuse", rule: "R6: more than 7 days since delivery" };
  if (o.used) return { action: "refuse", rule: "R7: item has been used" };
  if (o.amount > 50000) return { action: "escalate", rule: "R8: over 50,000 needs a human" };
  return { action: "approve", rule: "R9: meets refund policy", amount: o.amount };
}

// The ledger is saved to disk, so a restarted agent cannot refund the same order twice.
export function refund(orderId: string, ledger = "ledger.json", today = new Date()): Decision {
  const done: string[] = existsSync(ledger) ? JSON.parse(readFileSync(ledger, "utf8")) : [];
  if (done.includes(orderId)) return { action: "refuse", rule: "R0: already refunded" };
  const result = decide(orderId, today);
  if (result.action === "approve") {
    writeFileSync(ledger + ".tmp", JSON.stringify([...done, orderId]));
    renameSync(ledger + ".tmp", ledger);
  }
  return result;
}
