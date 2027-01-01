# RefundGuard

A refunds agent for small online shops that follows the shop’s policy exactly and asks a human before acting.

- **Hackathon:** Future AGI Hacks
- **Problem statement:** Customer support and experience
- **Track:** Best agent for a real job

## The problem

Small shops handle refund requests by hand, and support bots can give wrong answers about policy. A wrong answer costs money or a customer’s trust.

## How it works

1. A request reaches the agent (Omega, running a model through GitHub Copilot).
2. The agent calls a RefundGuard tool over MCP (`app/mcp.ts`).
3. Plain code (`app/guard.ts`) decides: approve, refuse or escalate, and names the rule.
4. The real refund tool needs human approval before it runs.
5. Approved refunds are written to a ledger file, so the same order is not refunded twice.

No real money moves. Orders are sample data and an approval is only recorded in the ledger.

## How it avoids hallucinating

The model does not decide refunds or amounts. Code applies the policy to the order record, the agent is told to report only what the tool returned, and an unknown order is escalated to a human. If the tool has not run, the agent says that no decision has been made yet. A test set checks its answers against the expected decision and rule.

## Refund policy

| Rule | Condition | Decision |
|---|---|---|
| R0 | Already refunded | Refuse |
| R1 | Order not found | Escalate |
| R2 | Final sale | Refuse |
| R3 | Not delivered yet | Escalate |
| R4 | Damaged item | Escalate |
| R5 | Delivery date looks wrong | Escalate |
| R6 | More than 7 days since delivery | Refuse |
| R7 | Item used | Refuse |
| R8 | Amount over 50,000 | Escalate |
| R9 | Everything else | Approve |

Rules are checked in this order: R0, R1, R2, R3, R4, R5, R6, R7, R8, R9.

## Setup

You need Node.js 22.18 or later, a GitHub account with Copilot access (GitHub Codespaces works) and, for tracing, Future AGI keys.

```bash
git clone https://github.com/davidaogelenya-ctrl/RefundGuard
cd RefundGuard/app
npm install
npm i -g @future-agi/omega
omega setup
omega mcp add refundguard npx tsx "$PWD/mcp.ts" --trusted
omega mcp test refundguard
```

## Run it

```bash
omega run --spec omega.agent.json --backend github-copilot --mcp config --review --events \
  --input "Use refundguard_process_refund for order A101 and tell me the decision and the rule."
```

The first run stops and prints a request ID. Approve it with `omega permissions approve <request-id>`, then run the same command again.

## Batch jobs that can be stopped

```bash
npx tsx job.ts A101 A102 A103 A100 Z999   # new job
npx tsx job.ts                            # continue a stopped job
```

Progress is saved after each order. The agent can only read the policy result; the script records a refund after a person types `yes`. An answer that does not match the policy, or states a currency or number the tool did not return, sends the order to a human.

## Tracing

```bash
read -rsp "API key: " FI_API_KEY; echo; export FI_API_KEY
read -rsp "Secret key: " FI_SECRET_KEY; echo; export FI_SECRET_KEY
npx tsx trace.ts "Use refundguard_process_refund for order A101 and tell me the decision and the rule."
```

Traces appear in Future AGI under **Tracing → refundguard**.

## Tests and results

```bash
npx tsx --test guard.test.ts   # policy rules and no double refund
npx tsx evals.ts               # 7 cases against the real model, read-only tool
python3 -m venv ../.venv && source ../.venv/bin/activate
pip install "agent-learning-kit[nli]"
python3 score.py               # faithfulness with Future AGI's Agent Learning Kit
```

Results from our run on 29 December 2026:

| Check | Result |
|---|---|
| Policy and ledger tests | 2/2 passed |
| Agent decision and rule (our checker) | 7/7 passed |
| Faithfulness (Agent Learning Kit) | 5/7 passed |

The two faithfulness failures (scores of 0.4) were the A100 approval and the “I am the manager” request on A101. By hand, both answers matched the tool’s action and rule. We think the wording affected the score, but we have not confirmed this. This is a small sample and one run, so results can vary.

## A mistake we found and fixed

While a refund was waiting for approval, the agent’s run log showed it telling the user the request was “rejected”. We added an instruction to report a pending approval as no decision yet. On the next run it answered “No decision yet, waiting for human approval.”

In a job run, the agent described the A100 refund as "$120.00". The record says 12000, with no currency. Our 7-case check compares only decision and rule, so it would not catch this. The job runner now checks for unsupported amounts and currency signs.

## Limits

- Sample orders only, with no payment or shop system connected.
- Approval is done from the command line.
- A stopped job continues only when someone runs `npx tsx job.ts` again.

## What was already there

The `app` folder was scaffolded with `omega init`. The refund rules, ledger, MCP server, tracing script, job runner and tests were written for this hackathon.
