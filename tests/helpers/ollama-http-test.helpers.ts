import { expect, vi } from 'vitest';

import { ModelProviderError } from '../../src/core/errors/model-provider.error.js';
import { OllamaHttpClient } from '../../src/infrastructure/providers/ollama/ollama-http.client.js';
import type { OllamaRequest } from '../../src/infrastructure/providers/ollama/ollama-request.model.js';

export const marker = 'SYNTHETIC_HTTP_SECRET';
export const request: OllamaRequest = {
  model: 'synthetic-model',
  messages: [{ role: 'user', content: 'Name a planet.' }],
  stream: false,
  think: false,
  options: {},
};

export function executeWith(
  mockFetch: ReturnType<typeof vi.fn<typeof fetch>>,
  baseUrl = 'http://127.0.0.1:11434',
) {
  mockFetch.mockRejectedValue(new Error('Unexpected fetch call'));
  vi.stubGlobal('fetch', mockFetch);
  return new OllamaHttpClient({
    baseUrl,
    timeoutMs: 120_000,
  }).executeRequest(request);
}

export function respondWith(response: Response) {
  return vi.fn<typeof fetch>().mockResolvedValueOnce(response);
}

export async function expectPublicError(
  execution: ReturnType<typeof executeWith>,
  code: ModelProviderError['code'],
  message: string,
  externalError?: unknown,
) {
  await execution.then(
    () => {
      throw new Error('Expected the HTTP request to reject');
    },
    (error: unknown) => {
      expect(error).toBeInstanceOf(ModelProviderError);
      expect(error).toMatchObject({
        name: 'ModelProviderError',
        code,
        message,
      });
      expect(error).not.toHaveProperty('cause');
      expect(error).not.toHaveProperty(
        'message',
        expect.stringContaining(marker),
      );
      expect(error).not.toHaveProperty(
        'stack',
        expect.stringContaining(marker),
      );
      if (externalError !== undefined) {
        expect(error).not.toBe(externalError);
      }
    },
  );
}
