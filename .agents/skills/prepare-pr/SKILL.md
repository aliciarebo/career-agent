---
name: prepare-pr
description: Draft a CareerAgent commit and pull request proposal from review and validation evidence.
---

# Pull request preparation

Read `AGENTS.md`. Confirm the current and intended target branches from
available evidence, inspect branch commits and working-tree changes, and
identify unrelated or temporary files. Report an unverified target explicitly.

Reuse `code-review` findings for the same code state or obtain a new read-only
review. Check applicable validation evidence against `AGENTS.md`. Report
missing mandatory checks and distinguish optional gaps from failures. Keep
local evidence, remote CI, and deployment separate. When available, tie remote
evidence to the exact validated revision and workflow run.

Propose focused Conventional Commit groups with exact files and draft Git
commands. Keep preparation read-only and apply the operation approval gates in
`AGENTS.md`. Draft the PR title and description in English with **What**,
**Why**, **Validation**, and **Notes**.

Report **READY** when the agreed deliverable is complete, required checks pass,
and no outstanding findings remain. Report **READY WITH WARNINGS** when only
non-blocking findings or optional gaps remain. Report **NOT READY** when a
required criterion, check, approval for the agreed deliverable, or mandatory
correction is outstanding. Publication approval is separate from readiness of
the local proposal.
