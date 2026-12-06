---
name: development-workflow
description: Route CareerAgent planning, development, review, and pull request preparation.
---

# Development workflow

Read `AGENTS.md` for shared rules, approvals, validation, and the correction
limit. Inspect the branch and working tree, establish the requested deliverable
and acceptance criteria, and read the applicable skills.

## Routes

- **Planning only:** inspect within scope, propose the plan and validation
  strategy, then wait for approval.
- **Development:** obtain plan approval under `AGENTS.md`. Use
  `implement-feature` for features or refactors, `fix-bug` for defects, and
  `generate-tests` for testing-only work. Gather final evidence, then use
  `code-review`. Use `prepare-pr` when PR preparation is in scope.
- **Review only:** use `code-review` and end with findings and a verdict.
- **PR preparation only:** use `prepare-pr` and reuse or obtain a read-only
  review of the current changes.

Planning, review-only, and PR-preparation-only work are read-only. Reuse existing
evidence and skip commands that would write files or exceed the request.

## Development coordination

The selected implementation skill owns focused validation. Reuse its work when
gathering final evidence. Check acceptance criteria and applicable repository
checks, and inspect the final diff, including relevant untracked files.

Treat review findings as evidence, not authorization. Resolve blocker and high
findings within approved scope. Assess medium findings against risk and
acceptance criteria. Report low and informational findings as suggestions unless
required by scope. Nested skills return their results and the shared counter
through their callers to this workflow. Use their evidence to route application
defects to `fix-bug` and test issues to `generate-tests` within approved scope.

This workflow alone decides whether another correction attempt is allowed.
Pass the current counter into each development skill. After a correction,
collect affected validation results and reassess the findings. Record each
unsuccessful attempt exactly once before deciding whether to start another,
using the counting and stopping rules in `AGENTS.md`. Carry the current value
forward across skills and phases. Escalate scope or authorization gaps to the
human.

Report acceptance criteria, skills used, validation, review findings, failed
correction count, and any pending approvals or blockers. For a requested PR
proposal, use the readiness status from `prepare-pr`. Respect an explicit
stopping point in the request.
