import { ModelProviderError } from '../../../core/errors/model-provider.error.js';
import type { ModelRequest } from '../../../core/models/model-request.model.js';
import { ModelRequestSchema } from '../../../core/schemas/model-request.schema.js';
import type { OllamaConfig } from './ollama-config.model.js';
import type { OllamaResponse } from './ollama-response.model.js';
import { OllamaConfigSchema } from './schemas/ollama-config.schema.js';
import { OllamaResponseSchema } from './schemas/ollama-response.schema.js';
import { isAllowedOllamaDestination } from './security/ollama-destination.policy.js';
import type { OllamaHttpConfig } from './ollama-http-config.model.js';
import { OllamaHttpConfigSchema } from './schemas/ollama-http-config.schema.js';

export function validateOllamaConfig(config: OllamaConfig): OllamaConfig {
  const result = OllamaConfigSchema.safeParse(config);

  if (!result.success) {
    throw new ModelProviderError(
      'INVALID_CONFIG',
      'Invalid Ollama provider configuration.',
    );
  }

  validateAllowedDestination(result.data.baseUrl);

  return result.data;
}

export function validateModelRequest(request: ModelRequest): ModelRequest {
  const result = ModelRequestSchema.safeParse(request);

  if (!result.success) {
    throw new ModelProviderError(
      'INVALID_REQUEST',
      'Invalid model generation request.',
    );
  }

  return result.data;
}

export function validateOllamaResponse(data: unknown): OllamaResponse {
  const result = OllamaResponseSchema.safeParse(data);

  if (!result.success) {
    throw new ModelProviderError(
      'INVALID_RESPONSE',
      'Invalid Ollama response structure.',
    );
  }

  return result.data;
}

export function validateOllamaCompletion(response: OllamaResponse): void {
  if (!response.done) {
    throw new ModelProviderError(
      'INCOMPLETE_GENERATION',
      'Ollama generation did not complete.',
    );
  }

  if (response.done_reason === 'length') {
    throw new ModelProviderError(
      'OUTPUT_TRUNCATED',
      'Ollama generation exceeded the output token limit.',
    );
  }

  if (response.message.content.trim().length === 0) {
    throw new ModelProviderError(
      'INVALID_RESPONSE',
      'Ollama returned empty response content.',
    );
  }
}
export function validateOllamaHttpConfig(
  config: OllamaHttpConfig,
): OllamaHttpConfig {
  const result = OllamaHttpConfigSchema.safeParse(config);

  if (!result.success) {
    throw new ModelProviderError(
      'INVALID_CONFIG',
      'Invalid Ollama provider configuration.',
    );
  }

  validateAllowedDestination(result.data.baseUrl);

  return result.data;
}
function validateAllowedDestination(baseUrl: string): void {
  if (!isAllowedOllamaDestination(baseUrl)) {
    throw new ModelProviderError(
      'DESTINATION_NOT_ALLOWED',
      'Ollama provider destination is not allowed.',
    );
  }
}
