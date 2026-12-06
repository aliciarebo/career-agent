---
name: code-review
description: Perform an evidence-based read-only review of CareerAgent changes.
---

# Code review

Read `AGENTS.md` and confirm the requirements and acceptance criteria. Inspect
staged, unstaged, and relevant untracked changes. Evaluate existing check
evidence for the reviewed state. Keep the review read-only.

Check correctness, compatibility, scope, readability, and the dependency
direction between application code, core contracts, and adapters. Apply the
trust, privacy, network, spending, factual grounding, and approval rules in
`AGENTS.md`. Inspect validation before mapping external data and before using
structured model content. Distinguish documented rules from implemented
controls and planned capabilities from current behavior.

Check that tests isolate providers and HTTP, cover meaningful failures, and
assert behavior independent of live inference. Identify missing or stale
evidence.

Report findings by severity with file and line, evidence, impact, and suggested
correction. Use BLOCKER for critical risks or approval blockers, HIGH for
significant defects or regressions, MEDIUM for reliability or maintainability
concerns, LOW for minor issues, and INFO for optional suggestions. Distinguish
confirmed findings from potential risks. End with acceptance criteria status and
an APPROVED, APPROVED WITH SUGGESTIONS, or CHANGES REQUESTED verdict.
