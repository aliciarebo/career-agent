---
name: implement-feature
description: Plan and implement scoped CareerAgent features and refactors.
---

# Feature implementation

1. Read `AGENTS.md`. Inspect the current implementation, working tree, and
   affected contracts.
2. Define acceptance criteria and identify affected files, provider boundaries,
   data flows, external calls, possible cost, and relevant failure modes.
3. Present the smallest suitable plan, including verification and risks. Apply
   the plan and operation approval gates in `AGENTS.md`.
4. Implement within scope, preserving the provider boundary and behavior relied
   on by existing callers.
5. Use `generate-tests` for applicable coverage and pass the current shared
   correction counter. When testing infrastructure is unavailable, report the
   gap and the scenarios that remain unverified.
6. Run applicable focused checks. Return nested results, suspected defects and
   their evidence, acceptance criteria status, changed files, and blockers to
   `development-workflow`. Return the latest shared counter unchanged. The
   coordinating workflow records outcomes and decides whether to route a
   correction.
