import type { ModelRequest } from '../../../core/models/model-request.model.js';
import type { ModelResponse } from '../../../core/models/model-response.model.js';
import type { ModelUsage } from '../../../core/models/model-usage.model.js';
import type { OllamaRequest } from './ollama-request.model.js';
import type { OllamaResponse } from './ollama-response.model.js';

export function buildOllamaRequest(
  request: ModelRequest,
  model: string,
): OllamaRequest {
  return {
    model,
    messages: request.messages,
    stream: false,
    think: false,
    options: {
      ...(request.temperature !== undefined
        ? { temperature: request.temperature }
        : {}),
      ...(request.maxOutputTokens !== undefined
        ? { num_predict: request.maxOutputTokens }
        : {}),
    },
  };
}

export function mapOllamaResponse(
  response: OllamaResponse,
  elapsedMs: number,
): ModelResponse {
  return {
    content: response.message.content,
    model: response.model,
    provider: 'ollama',
    durationMs: elapsedMs,
    usage: mapOllamaUsage(response),
  };
}

function mapOllamaUsage(response: OllamaResponse): ModelUsage | null {
  if (
    response.prompt_eval_count === undefined ||
    response.eval_count === undefined
  ) {
    return null;
  }

  return {
    inputTokens: response.prompt_eval_count,
    outputTokens: response.eval_count,
    totalTokens: response.prompt_eval_count + response.eval_count,
  };
}
