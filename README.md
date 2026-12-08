# CareerAgent

CareerAgent is an early-stage local prototype for an AI-powered career intelligence and interview preparation platform. The current CLI entry point is a demonstration that sends a sample prompt to a local Ollama model and displays its response and metrics.

## Project objectives

- Help users understand how their experience aligns with career opportunities.
- Support interview preparation through practice questions and feedback.
- Keep application code independent of the model provider so that providers can be replaced as the project grows.

## Current implementation

- Provider-independent TypeScript contracts for generation requests, responses, and token usage.
- A local Ollama chat adapter that uses native `fetch` for non-streaming generation.
- Client-side latency measurement and token counts when Ollama reports them.
- Runtime validation of provider configuration, generation requests, and Ollama responses.
- Typed provider errors for validation, transport, and generation failures.
- A demonstration CLI and a shared Prettier configuration.

## Technology stack

- Node.js 24 and npm
- TypeScript with strict type checking, ECMAScript modules, and `tsx` for development
- Ollama with `qwen3:4b-instruct` for local inference
- Zod for runtime validation and inferred TypeScript types
- Vitest for automated tests and V8 for coverage
- ESLint with typescript-eslint for type-aware static analysis
- Prettier for formatting

## Architecture

The project follows a small ports-and-adapters structure inspired by Clean Architecture.

| Location                               | Responsibility                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| `src/core/`                            | Defines `ModelProvider`, generation contracts, request schemas, usage, and errors.   |
| `src/infrastructure/providers/ollama/` | Implements the Ollama adapter, including its payload types, schemas, and URL policy. |
| `src/index.ts`                         | Selects and configures the provider and runs the CLI with a fixed synthetic prompt.  |

Within the adapter:

- `OllamaModelProvider` implements `ModelProvider`, orchestrates generation,
  and measures elapsed time from the HTTP call through response validation.
- `OllamaHttpClient` owns the endpoint, fetch options, timeout, body size limit
  and cleanup, JSON parsing, and transport error translation. It returns
  parsed data as `unknown`.
- `ollama.mapper.ts` builds the non-streaming Ollama payload from the validated
  request and maps a validated Ollama response to `ModelResponse`, including
  latency and token usage.
- `ollama.validator.ts` validates configuration, requests, response shape,
  and completion, and reports failures through `ModelProviderError`.
  Both configuration validators apply the same destination policy in `security/`.
- In `schemas/`, `OllamaHttpConfigSchema` defines the shared URL and timeout
  constraints. `OllamaConfigSchema` extends it with the model name.

On construction, the provider validates its full configuration and passes the
URL and timeout to the HTTP client, which validates its own configuration.
For each generation, the provider validates the core request and maps it to
an Ollama payload. The client sends the payload and parses the response.
The provider validates the returned data's shape and completion before
mapping it to the core response. Application workflows depend on
`ModelProvider`, and Ollama-specific details stay inside the adapter.

## Local setup

The steps below are for people setting up and running CareerAgent locally.
Automated agents must obtain explicit human approval before running
`npm run dev` or `npm start`, including confirmation of the inference
destination, purpose, and permitted data. Agents also need explicit approval
before installing dependencies or making any external request, including
downloads.

You need Node.js 24.x with npm, Ollama, and enough local disk space and memory to run the model.

1. Download and install Ollama for your operating system from the [official Ollama download page](https://ollama.com/download).
2. Start the Ollama desktop app or run `ollama serve` in a separate terminal if the server is not already running. The demonstration expects Ollama at `http://127.0.0.1:11434`.
3. Pull the model used by the demonstration.

   ```sh
   ollama pull qwen3:4b-instruct
   ```

4. From the repository root, install the locked dependencies and run the demonstration.

   ```sh
   npm ci
   npm run dev
   ```

   To run the compiled demonstration, use `npm run build` followed by `npm start`.

## Runtime validation

Zod schemas define the runtime constraints and infer the TypeScript types for
Ollama configuration, model messages and requests, and Ollama responses. The
request schema belongs to the provider-independent core. The configuration and
response schemas belong to the Ollama adapter.

1. **Configuration.** The adapter validates configuration on construction.
   `baseUrl` must be a parseable HTTP or HTTPS URL without embedded credentials,
   a query, or a fragment. Its normalized pathname must be `/`. The normalized
   origin must be `http://127.0.0.1:11434` or `http://[::1]:11434`.
   The hostname `localhost` is rejected. `model` is trimmed and must be nonempty.
   `timeoutMs` must be an integer from 1 to 2,147,483,647.
2. **Request.** Before sending it, the adapter requires at least one message
   with a `system`, `user`, or `assistant` role and a string containing
   non-whitespace text. Message content is preserved verbatim. Optional
   `temperature` must be a finite number from 0 to 2 inclusive. Optional
   `maxOutputTokens` must be a positive safe integer.
3. **Response.** After a successful HTTP status, the adapter parses JSON as
   untrusted data and validates its shape. It requires a nonempty `model`
   string, a `message` with string `role` and `content`, and a boolean
   `done`. Optional `message.thinking` and `done_reason` must be strings. Optional
   `total_duration`, `prompt_eval_count`, and `eval_count` must be
   nonnegative safe integers. When both counts are present, their sum must
   also be a safe integer. Usage is `null` if either count is absent.

The adapter reports failures through `ModelProviderError`. Invalid
configuration and requests use `INVALID_CONFIG` and `INVALID_REQUEST`.
Invalid JSON or response shape uses `INVALID_RESPONSE`. After shape
validation, `done: false` yields `INCOMPLETE_GENERATION`, then
`done_reason: 'length'` yields `OUTPUT_TRUNCATED`. Otherwise, empty or
whitespace-only content yields `INVALID_RESPONSE`.

Validation errors use fixed messages that omit configuration values, prompt
text, response bodies, and Zod diagnostics. The invalid JSON error also omits
the original parser error, which may contain response text.

## HTTP safeguards

- The adapter always sends a POST to `/api/chat` on the allowed origin.
  Fetch uses `redirect: 'error'`, so it rejects redirects automatically
  before contacting the redirect target.
- One timeout signal covers the HTTP request and consumption of its response
  body. Body reads use the time remaining from the original request budget.
- Ollama generation uses `stream: false`, while the adapter still reads the
  HTTP response body in chunks. It counts bytes as they arrive and rejects
  bodies larger than 5 MiB (5,242,880 bytes) before parsing JSON.
- For a non-success HTTP status, the adapter attempts to cancel the unread
  body. If reading fails or the size limit is exceeded, it attempts to cancel
  through the reader and releases the reader lock. Cleanup is best-effort,
  and rejected cancellation promises are ignored.
- Exception translation is scoped to the fetch and body-reading/JSON-parsing
  steps. A failure associated with the timeout signal yields `TIMEOUT`.
  A `TypeError` in those steps yields `CONNECTION_ERROR`, including a redirect
  rejected by fetch. Invalid JSON yields `INVALID_RESPONSE`. A non-success
  HTTP status yields `HTTP_ERROR`. Request serialization, response shape
  validation, and completion checks run outside those exception handlers.

The shared provider contract adds these error codes for the HTTP safeguards.

- `DESTINATION_NOT_ALLOWED` identifies a validly formed configuration whose
  normalized origin is outside the allowlist.
- `RESPONSE_TOO_LARGE` identifies a response body that exceeds the byte limit.
- `UNEXPECTED_PROVIDER_ERROR` identifies other exceptions caught during fetch,
  body reading, or JSON parsing.

Translated transport errors use controlled messages that omit raw exceptions,
causes, URLs, prompts, and response bodies. HTTP and timeout messages can
include the status code or configured timeout. On failure, the CLI prints the
code and message for recognized provider errors, with a generic message for
`UNEXPECTED_PROVIDER_ERROR` and other exceptions. It omits stack traces and
sets exit code 1.

## npm scripts

| Command                  | Purpose                                                                    |
| ------------------------ | -------------------------------------------------------------------------- |
| `npm run dev`            | Run the TypeScript demonstration with `tsx`.                               |
| `npm run build`          | Compile TypeScript into `dist/`.                                           |
| `npm start`              | Run the compiled demonstration.                                            |
| `npm run typecheck`      | Check TypeScript types without emitting files.                             |
| `npm run typecheck:test` | Typecheck source, tests, and Vitest configuration without emitting files.  |
| `npm test`               | Run all tests once.                                                        |
| `npm run test:watch`     | Run Vitest in watch mode locally.                                          |
| `npm run test:coverage`  | Run all tests once, generate V8 reports, and enforce coverage thresholds.  |
| `npm run format`         | Apply the configured Prettier formatting.                                  |
| `npm run format:check`   | Check formatting without changing files.                                   |
| `npm run lint`           | Check source and test TypeScript with ESLint.                              |
| `npm run lint:fix`       | Apply available ESLint fixes and report remaining violations.              |
| `npm run validate`       | Check formatting, lint, check source and test types, and build to `dist/`. |
| `npm run validate:fix`   | Apply Prettier formatting, then run the checks and build in `validate`.    |

## Linting

ESLint uses Flat Config in `eslint.config.mjs`. It combines the recommended
JavaScript and type-checked typescript-eslint rules. The parser's
`projectService` uses TypeScript's project service to supply type information
to lint rules.

The lint scripts target `src` and `tests`. Rules apply to `src/**/*.ts` and
`tests/**/*.ts`, and the config globally ignores `dist/`, `coverage/`,
`node_modules/`, and `data/`. Both lint commands require zero errors and zero
warnings (`--max-warnings=0`). Run `npm run lint:fix` separately to apply ESLint
fixes.

Key typescript-eslint rules include the following.

- `no-explicit-any` rejects explicit `any` annotations.
- `no-floating-promises` accepts awaiting or returning a promise, attaching a
  rejection handler, or marking the expression with `void`. By itself, `void`
  discards the expression's value and leaves any rejection unhandled. The
  repository prohibits using `void` solely to silence lint. Intentionally
  detached promises must handle rejection appropriately.
- `no-unsafe-assignment` flags assignments that let values typed as `any` flow
  into variables or properties. Use `unknown` and narrow or validate it before use.
- `consistent-type-imports` requires `import type` for imports used only as types.
- `no-non-null-assertion` rejects postfix `!` assertions. Narrow the value or
  handle the missing case.
- `@typescript-eslint/no-unused-vars` reports unused bindings as errors.
  The `argsIgnorePattern`, `varsIgnorePattern`, and `caughtErrorsIgnorePattern`
  options all use `^_`, which exempts arguments, variables, and caught errors
  whose names start with an underscore.

ESLint flags code patterns such as unmanaged promises. Prettier checks and
rewrites formatting. TypeScript checks type correctness and compiles the source
for the build. Vitest executes tests to verify behavior and reports coverage
through V8 when requested.

## Testing

Vitest runs isolated `tests/**/*.spec.ts` suites in Node.js. The test
configuration uses explicit Vitest imports and resets mocks and stubs between
tests.

| Location                                      | Responsibility                                                                                     |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `tests/unit/core/`                            | Check core request and message schemas and provider errors.                                        |
| `tests/unit/infrastructure/providers/ollama/` | Check schemas, destination policy, mapper, validator, and HTTP client behavior in isolation.       |
| `tests/unit/network-guard.spec.ts`            | Verify the fetch guard.                                                                            |
| `tests/integration/ollama/`                   | Cover provider orchestration, validation order, and sanitized error propagation with mocked fetch. |
| `tests/integration/cli/`                      | Run the CLI in-process and check console calls and exit-code handling with mocked fetch.           |
| `tests/fixtures/` and `tests/helpers/`        | Provide synthetic response fixtures and HTTP test helpers.                                         |
| `tests/setup/`                                | Install the fetch guard before suite modules load.                                                 |

The HTTP client unit suites cover configuration and request execution,
transport errors, timeout behavior, and response body handling with mocked
fetch. The integration suites exercise representative paths through the
assembled components.

The guard replaces global `fetch` with a function that rejects with
`TEST_NETWORK_BLOCKED`. Tests that need transport behavior install typed
fetch stubs. The setup removes global stubs and reinstalls the guard after
each test. This guard covers global fetch calls in the Vitest environment.
Other network APIs and subprocesses are outside its scope.

V8 coverage measures `src/**/*.ts` and enforces a global minimum of 95%
for each metric: statements, branches, functions, and lines. The coverage
command prints a text report and writes HTML and JSON summary reports to
the ignored `coverage/` directory.

On December 8, 2026, a local Windows run of `npm run test:coverage` with
Node.js 24.23.0 and Vitest 5.1.2 passed **238 tests in 15 files**. It measured
**100% coverage for statements, branches, functions, and lines**.
These results describe that run. Use a fresh run to verify later revisions.

Mocked transport exercises the adapter's options, response handling, and
error mapping. Live HTTP behavior, proxy and dispatcher behavior, and
interoperability with an Ollama server remain outside its coverage.
In-process CLI tests assert console calls and `process.exitCode`. Compiled
CLI startup, shell behavior, and subprocess output and exit status remain
outside their coverage. The deterministic suite checks software behavior
with known inputs and expected results. Future AI evaluations will assess
model output quality against use-case criteria.

## Continuous integration

The GitHub Actions `CI` workflow runs the `Validate` job on pull requests
targeting `main`, pushes to `main`, and manual dispatch. It uses Ubuntu and
Node.js 24 and installs locked dependencies with `npm ci` before running
formatting checks, `npm run lint`, source and test type checks, coverage tests,
and the build.

For coverage, the workflow uses `sudo -n unshare --net` to create a Linux
network namespace and `setpriv` to drop to the runner UID and GID, initialize
its supplementary groups, and prevent gaining new privileges. Before Vitest
runs, the wrapper verifies that the namespace differs from the original,
both real and effective UIDs are non-root, `NoNewPrivs` is active, loopback is
the only interface, and both IPv4 and IPv6 routing tables are empty.

The wrapper records the absolute Node.js and npm paths and the Node.js version
before entering the namespace. Inside, it prepends the original Node.js
directory to `PATH` and verifies both executable paths and the Node.js version
before executing npm. A failed setup or verification aborts the coverage step.
PR #5 validated the coverage step's network isolation on a Linux runner.
PR #6 validated the ESLint quality gate on a Linux runner and was merged
as `dc3a7d4`. Remote CI execution for the current Ollama provider and test
refactoring is pending.

## Current limitations

- The CLI runs a fixed demonstration prompt. Career analysis and interview practice workflows are still planned.
- URL-level restrictions do not guarantee network isolation or service
  authentication. Custom dispatchers and proxies are outside the verified
  guarantees.
- The response size limit applies to bytes read from the body stream. Total
  process memory usage can exceed that limit.
- Real personal data remains outside the current prototype scope. Use synthetic
  examples.
- Do not commit personal data, CVs, credentials, or API keys.

## Planned features

- Privacy safeguards for handling user data.
- Structured model outputs with use-case-specific shape and semantic validation.
- Career profile and job alignment analysis.
- Interview practice with tailored questions and feedback.
- Deployment automation.

## Author

Alicia Rebollo · GitHub [@aliciarebo](https://github.com/aliciarebo)
