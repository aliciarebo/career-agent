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
- Typed provider errors for HTTP failures, connection failures, timeouts, invalid JSON, incomplete generation, and output truncation.
- A demonstration CLI and a shared Prettier configuration.

## Technology stack

- Node.js 24 and npm
- TypeScript with strict type checking, ECMAScript modules, and `tsx` for development
- Ollama with `qwen3:4b-instruct` for local inference
- Prettier for formatting

## Architecture

The project follows a small ports-and-adapters structure inspired by Clean Architecture.

| Location                               | Responsibility                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `src/core/`                            | Defines the model provider interface, request and response types, usage metrics, and provider error codes.                           |
| `src/infrastructure/providers/ollama/` | Implements the provider interface and handles Ollama-specific payloads, HTTP communication, response mapping, and completion checks. |
| `src/index.ts`                         | Configures the Ollama adapter and runs the CLI demonstration with a fixed sample prompt.                                             |

## Local setup

You need Node.js 24.x with npm, Ollama, and enough local disk space and memory to run the model.

1. Download and install Ollama for your operating system from the [official Ollama download page](https://ollama.com/download).
2. Start the Ollama desktop app or run `ollama serve` in a separate terminal if the server is not already running. The demonstration expects Ollama at `http://localhost:11434`.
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

## npm scripts

| Command                | Purpose                                        |
| ---------------------- | ---------------------------------------------- |
| `npm run dev`          | Run the TypeScript demonstration with `tsx`.   |
| `npm run build`        | Compile TypeScript into `dist/`.               |
| `npm start`            | Run the compiled demonstration.                |
| `npm run typecheck`    | Check TypeScript types without emitting files. |
| `npm run format`       | Apply the configured Prettier formatting.      |
| `npm run format:check` | Check formatting without changing files.       |

## Current limitations

- The CLI runs a fixed demonstration prompt. Career analysis and interview practice workflows are still planned.
- Runtime response validation, automated tests, and CI/CD are not implemented yet.
- Use synthetic examples until the relevant validation and privacy safeguards are implemented. Do not use real personal data in the current prototype.
- Do not commit personal data, CVs, credentials, or API keys.

## Planned features

- Runtime validation of provider responses and privacy safeguards for handling user data.
- Career profile and job alignment analysis.
- Interview practice with tailored questions and feedback.
- Automated tests and CI/CD.

## Author

Alicia Rebollo · GitHub [@aliciarebo](https://github.com/aliciarebo)
