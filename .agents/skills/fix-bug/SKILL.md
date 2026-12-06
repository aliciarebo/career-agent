---
name: fix-bug
description: Diagnose CareerAgent defects and verify scoped fixes.
---

# Bug fixing

1. Read `AGENTS.md`, inspect the working tree, and establish the expected and
   observed behavior.
2. Reproduce safely with synthetic payloads and mocked transport or a fake
   provider. Separate application defects, test setup errors, and environmental
   failures. When reproduction is unavailable, distinguish evidence from
   hypotheses.
3. Identify the root cause and propose a targeted fix and regression coverage.
   Obtain or reuse approval under `AGENTS.md`.
4. Apply the fix and use `generate-tests` when a regression test is applicable.
   Pass the current shared correction counter. Keep the implementation
   diagnosis here and test safety and execution in the testing skill.
5. Revalidate affected behavior and return the evidence, nested results, and
   current shared counter unchanged to `development-workflow`. Let the
   coordinating workflow record the outcome and decide whether to retry.

Report the root cause, reproduction evidence, changes, regression coverage,
check results, and remaining uncertainty.
