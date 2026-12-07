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
- Prettier for formatting

## Architecture

The project follows a small ports-and-adapters structure inspired by Clean Architecture.

| Location                               | Responsibility                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `src/core/`                            | Defines the model provider interface, request and response types, usage metrics, and provider error codes.                           |
| `src/infrastructure/providers/ollama/` | Implements the provider interface and handles Ollama-specific payloads, HTTP communication, response mapping, and completion checks. |
| `src/index.ts`                         | Configures the Ollama adapter and runs the CLI demonstration with a fixed sample prompt.                                             |

## Local setup

Running the demo with `npm run dev` or `npm start` requires explicit human
approval for local inference. Confirm the destination, purpose, and permitted
data before running either command. Installation and model downloads are
separate operations that require approval before making external requests.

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

| Command                | Purpose                                                                    |
| ---------------------- | -------------------------------------------------------------------------- |
| `npm run dev`          | Run the TypeScript demonstration with `tsx`.                               |
| `npm run build`        | Compile TypeScript into `dist/`.                                           |
| `npm start`            | Run the compiled demonstration.                                            |
| `npm run typecheck`    | Check TypeScript types without emitting files.                             |
| `npm run format`       | Apply the configured Prettier formatting.                                  |
| `npm run format:check` | Check formatting without changing files.                                   |
| `npm run validate`     | Check formatting and types, then build to `dist/`.                         |
| `npm run validate:fix` | Rewrite files with Prettier, then run `validate`, which builds to `dist/`. |

## Continuous integration

The GitHub Actions `CI` workflow runs the `Validate` job on pull requests
targeting `main`, pushes to `main`, and manual dispatch. It uses Ubuntu and
Node.js 24, installs locked dependencies with `npm ci`, then runs formatting
checks, TypeScript checks, and compilation. These validation steps require no
Ollama service. The workflow performs no inference or deployment.

## Current limitations

- The CLI runs a fixed demonstration prompt. Career analysis and interview practice workflows are still planned.
- URL-level restrictions do not guarantee network isolation or service
  authentication. Custom dispatchers and proxies are outside the verified
  guarantees.
- The response size limit applies to bytes read from the body stream. Total
  process memory usage can exceed that limit.
- Verification of the HTTP safeguards currently consists of temporary offline
  scenarios using synthetic data. A permanent automated test suite is still
  pending.
- Real personal data remains outside the current prototype scope. Use synthetic
  examples.
- Do not commit personal data, CVs, credentials, or API keys.

## Planned features

- Privacy safeguards for handling user data.
- Structured model outputs with use-case-specific shape and semantic validation.
- Career profile and job alignment analysis.
- Interview practice with tailored questions and feedback.
- Offline automated tests with Vitest and linting with ESLint.
- Deployment automation.

## Author

Alicia Rebollo · GitHub [@aliciarebo](https://github.com/aliciarebo)
