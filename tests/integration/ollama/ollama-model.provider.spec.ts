import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ModelProviderError } from '../../../src/core/errors/model-provider.error.js';
import type { ModelRequest } from '../../../src/core/models/model-request.model.js';
import { OllamaModelProvider } from '../../../src/infrastructure/providers/ollama/ollama-model.provider.js';
import { createOllamaResponse } from '../../fixtures/ollama/ollama-response.fixture.js';

const config = {
  baseUrl: 'http://127.0.0.1:11434',
  model: '  synthetic-request-model  ',
  timeoutMs: 120_000,
};

const request = {
  messages: [{ role: 'user', content: 'Name a planet.' }],
} satisfies ModelRequest;

describe('OllamaModelProvider', () => {
  let mockFetch: ReturnType<typeof vi.fn<typeof fetch>>;
  let provider: OllamaModelProvider;

  beforeEach(() => {
    mockFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('Unexpected fetch call'));
    vi.stubGlobal('fetch', mockFetch);
    provider = new OllamaModelProvider(config);
  });

  it('uses the validated configuration and maps the generated response', async () => {
    const messages = [
      { role: 'system', content: 'Answer concisely.' },
      { role: 'user', content: 'Explain Angular.' },
      { role: 'assistant', content: 'It is a web framework.' },
      { role: 'user', content: '  Give an example.\nUse one sentence.  ' },
    ] satisfies ModelRequest['messages'];
    const content = '  Mars.\n';
    const response = createOllamaResponse({
      model: 'synthetic-response-model',
      message: { role: 'assistant', content, thinking: 'Synthetic reasoning' },
    });
    mockFetch.mockResolvedValueOnce(Response.json(response));
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(142);

    const result = await provider.generate({
      messages: messages.map((message) => ({ ...message })),
      temperature: 0.3,
      maxOutputTokens: 256,
    });

    expect(mockFetch).toHaveBeenCalledOnce();
    const [endpoint, init] = mockFetch.mock.calls[0] ?? [];
    expect(endpoint).toEqual(new URL('/api/chat', config.baseUrl));
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const body = init?.body;
    if (typeof body !== 'string') {
      throw new Error('Expected fetch to receive a JSON request body');
    }
    const payload: unknown = JSON.parse(body);
    expect(payload).toStrictEqual({
      model: 'synthetic-request-model',
      messages,
      stream: false,
      think: false,
      options: { temperature: 0.3, num_predict: 256 },
    });
    expect(result).toStrictEqual({
      content,
      model: response.model,
      provider: 'ollama',
      durationMs: 42,
      usage: { inputTokens: 30, outputTokens: 10, totalTokens: 40 },
    });
  });

  it('rejects invalid requests before fetch', async () => {
    await expect(provider.generate({ messages: [] })).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'INVALID_REQUEST',
      message: 'Invalid model generation request.',
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: 'a blank model and an unauthorized destination',
      overrides: { model: ' ', baseUrl: 'http://ollama.example.test:11434' },
      code: 'INVALID_CONFIG',
    },
    {
      name: 'an unauthorized destination with a valid model',
      overrides: { baseUrl: 'http://127.0.0.1:11435' },
      code: 'DESTINATION_NOT_ALLOWED',
    },
  ])('rejects $name before fetch', ({ overrides, code }) => {
    expect(() => new OllamaModelProvider({ ...config, ...overrides })).toThrow(
      expect.objectContaining({ name: 'ModelProviderError', code }),
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: 'an incomplete generation without message content',
      payload: {
        ...createOllamaResponse({ done: false }),
        message: { role: 'assistant' },
      },
    },
    {
      name: 'a truncated generation with a negative token count',
      payload: createOllamaResponse({ done_reason: 'length', eval_count: -1 }),
    },
  ])(
    'validates response structure before completion for $name',
    async ({ payload }) => {
      mockFetch.mockResolvedValueOnce(Response.json(payload));

      await expect(provider.generate(request)).rejects.toMatchObject({
        name: 'ModelProviderError',
        code: 'INVALID_RESPONSE',
        message: 'Invalid Ollama response structure.',
      });
      expect(mockFetch).toHaveBeenCalledOnce();
    },
  );

  it.each([
    {
      name: 'an incomplete generation marked as truncated',
      done: false,
      code: 'INCOMPLETE_GENERATION',
      message: 'Ollama generation did not complete.',
    },
    {
      name: 'a truncated generation',
      done: true,
      code: 'OUTPUT_TRUNCATED',
      message: 'Ollama generation exceeded the output token limit.',
    },
  ])(
    'prioritizes $name over empty content',
    async ({ done, code, message }) => {
      mockFetch.mockResolvedValueOnce(
        Response.json(
          createOllamaResponse({
            done,
            done_reason: 'length',
            message: { role: 'assistant', content: '' },
          }),
        ),
      );

      await expect(provider.generate(request)).rejects.toMatchObject({
        name: 'ModelProviderError',
        code,
        message,
      });
      expect(mockFetch).toHaveBeenCalledOnce();
    },
  );

  const externalMarker = 'SYNTHETIC_EXTERNAL_CONTENT';
  it.each([
    {
      name: 'an HTTP 503',
      response: () =>
        new Response(externalMarker, {
          status: 503,
          statusText: externalMarker,
        }),
      code: 'HTTP_ERROR',
      message: 'Ollama request failed: HTTP 503',
    },
    {
      name: 'malformed JSON',
      response: () => new Response(`{"content":"${externalMarker}`),
      code: 'INVALID_RESPONSE',
      message: 'Invalid JSON response from Ollama.',
    },
  ])(
    'propagates the sanitized transport error for $name',
    async ({ response, code, message }) => {
      mockFetch.mockResolvedValueOnce(response());

      await provider.generate(request).then(
        () => {
          throw new Error('Expected generation to reject');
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
            'stack',
            expect.stringContaining(externalMarker),
          );
        },
      );
      expect(mockFetch).toHaveBeenCalledOnce();
    },
  );
});
