# Scores each saved agent answer against what the refund tool returned, using Future AGI's Agent Learning Kit.
import json

from fi.alk.evals import evaluate

results = json.load(open("eval-results.json"))
scores = []

for case in results:
    tool = json.loads(case["context"]) if case["context"] else {}
    # The tool returns JSON, so it is written out as plain sentences for the scorer.
    source = (
        f"Order {case['order']}. The decision is {tool.get('action', 'unknown')}. "
        f"The rule is {tool.get('rule', 'unknown')}."
    )
    result = evaluate("faithfulness", output=case["answer"], context=source)
    scores.append({"name": case["name"], "order": case["order"], "score": result.score, "passed": result.passed})
    print(f"{'PASS' if result.passed else 'FAIL'}  {case['name']} ({case['order']}): {result.score}")

json.dump(scores, open("faithfulness-results.json", "w"), indent=2)
print(f"\nFaithfulness: {sum(bool(s['passed']) for s in scores)}/{len(scores)} passed")
