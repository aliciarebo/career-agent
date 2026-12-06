---
name: generate-tests
description: Plan and run deterministic offline tests for CareerAgent when tooling is available.
---

# Testing workflow

Read `AGENTS.md` for shared test safety and approval rules. Inspect
`package.json`, TypeScript configuration, and existing tests for the approved
runner and test layout. If no runner is configured, report that execution is
unavailable and list the pending scenarios. Do not invent a test command.

When a harness exists, verify isolation before execution and record a safe
pre-change baseline where feasible. If the suite is unsafe, run only verified
isolated checks and report the limitation. Verify changed code separately.

- Exercise application behavior through a fake `ModelProvider`. Exercise
  adapters through mocked HTTP and use controlled clocks for timing assertions.
  Fail on unexpected transport calls. Avoid assertions on live model wording.
- For provider changes, consider valid responses, optional usage counts, invalid
  JSON, wrong field types, missing fields, HTTP and connection failures,
  timeouts, incomplete generation, and truncation.
- For future career workflows, test unsupported professional claims, malicious
  embedded instructions, malformed structured output, sensitive data handling,
  and blocked unauthorized transfers or paid calls.

Review the test diff. Return cases, commands, observed results, failures, gaps,
and any suspected application defects with supporting evidence to the caller
for forwarding to `development-workflow` when nested. Return the shared
correction counter unchanged. Do not invoke `fix-bug` or start another
correction attempt.
