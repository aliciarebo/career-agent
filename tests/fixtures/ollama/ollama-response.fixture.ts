import type { OllamaResponse } from '../../../src/infrastructure/providers/ollama/ollama-response.model.js';

export function createOllamaResponse(
  overrides: Partial<OllamaResponse> = {},
): OllamaResponse {
  return {
    model: 'qwen3:4b-instruct',
    message: {
      role: 'assistant',
      content: 'Angular is a web application framework.',
    },
    done: true,
    done_reason: 'stop',
    total_duration: 1_000_000_000,
    prompt_eval_count: 30,
    eval_count: 10,
    ...overrides,
  };
}
