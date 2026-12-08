import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ModelRequest } from '../../../src/core/models/model-request.model.js';
import { OllamaModelProvider } from '../../../src/infrastructure/providers/ollama/ollama-model.provider.js';
import { createOllamaResponse } from '../../fixtures/ollama/ollama-response.fixture.js';

const config = {
  baseUrl: 'http://127.0.0.1:11434',
  model: 'qwen3:4b-instruct',
  timeoutMs: 120_000,
};

const request = {
  messages: [{ role: 'user', content: 'Explain Angular.' }],
} satisfies ModelRequest;

describe('OllamaModelProvider', () => {
  let provider: OllamaModelProvider;
  let mockFetch: ReturnType<typeof vi.fn<typeof fetch>>;

  beforeEach(() => {
    mockFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('Unexpected fetch call'));
    vi.stubGlobal('fetch', mockFetch);
    provider = new OllamaModelProvider(config);
  });

  function respondWith(payload: unknown = createOllamaResponse()): void {
    mockFetch.mockResolvedValueOnce(Response.json(payload));
  }

  function sentBody(): unknown {
    expect(mockFetch).toHaveBeenCalledOnce();
    const body = mockFetch.mock.calls[0]?.[1]?.body;
    if (typeof body !== 'string') {
      throw new Error('Expected fetch to receive a JSON request body');
    }

    return JSON.parse(body);
  }

  it('maps a successful generation with complete token usage', async () => {
    const content = '  Angular is a web application framework.\n';
    const response = createOllamaResponse({
      model: 'synthetic-response-model',
      message: { role: 'assistant', content, thinking: 'Synthetic reasoning' },
    });
    respondWith(response);

    const result = await provider.generate(request);
    const numberMatcher: unknown = expect.any(Number);

    expect(result).toStrictEqual({
      content,
      model: response.model,
      provider: 'ollama',
      durationMs: numberMatcher,
      usage: {
        inputTokens: 30,
        outputTokens: 10,
        totalTokens: 40,
      },
    });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it('sends the expected request while preserving message roles, order, and content', async () => {
    respondWith();
    const messages = [
      { role: 'system', content: 'Answer concisely.' },
      { role: 'user', content: 'Explain Angular.' },
      { role: 'assistant', content: 'It is a web framework.' },
      { role: 'user', content: '  Give an example.\nUse one sentence.  ' },
    ] satisfies ModelRequest['messages'];

    await provider.generate({
      messages,
      temperature: 0.3,
      maxOutputTokens: 256,
    });

    expect(mockFetch).toHaveBeenCalledExactlyOnceWith(
      new URL('http://127.0.0.1:11434/api/chat'),
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
      }),
    );
    expect(mockFetch.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(sentBody()).toStrictEqual({
      model: config.model,
      messages,
      stream: false,
      think: false,
      options: { temperature: 0.3, num_predict: 256 },
    });
  });

  it.each([
    { label: 'omitted', parameters: {} },
    {
      label: 'explicitly undefined',
      parameters: { temperature: undefined, maxOutputTokens: undefined },
    },
  ])(
    'omits generation options when parameters are $label',
    async ({ parameters }) => {
      respondWith();

      await provider.generate({ ...request, ...parameters });

      expect(sentBody()).toHaveProperty('options', {});
    },
  );

  it.each([1, Number.MAX_SAFE_INTEGER])(
    'preserves zero temperature and a token limit of %s',
    async (maxOutputTokens) => {
      respondWith();

      await provider.generate({ ...request, temperature: 0, maxOutputTokens });

      expect(sentBody()).toHaveProperty('options', {
        temperature: 0,
        num_predict: maxOutputTokens,
      });
    },
  );

  it.each([
    { label: 'no messages', overrides: { messages: [] } },
    {
      label: 'blank message content',
      overrides: { messages: [{ role: 'user', content: ' \n ' }] },
    },
    { label: 'temperature below zero', overrides: { temperature: -0.1 } },
    { label: 'temperature above two', overrides: { temperature: 2.1 } },
    { label: 'zero token limit', overrides: { maxOutputTokens: 0 } },
    { label: 'fractional token limit', overrides: { maxOutputTokens: 1.5 } },
  ] satisfies { label: string; overrides: Partial<ModelRequest> }[])(
    'rejects requests with $label before fetch',
    async ({ overrides }) => {
      await expect(
        provider.generate({ ...request, ...overrides }),
      ).rejects.toMatchObject({
        name: 'ModelProviderError',
        code: 'INVALID_REQUEST',
      });
      expect(mockFetch).not.toHaveBeenCalled();
    },
  );

  it.each([
    { label: 'an invalid URL', overrides: { baseUrl: 'invalid-url' } },
    { label: 'a blank model', overrides: { model: ' ' } },
    { label: 'a zero timeout', overrides: { timeoutMs: 0 } },
  ])('rejects configuration with $label before fetch', ({ overrides }) => {
    expect(() => new OllamaModelProvider({ ...config, ...overrides })).toThrow(
      expect.objectContaining({
        name: 'ModelProviderError',
        code: 'INVALID_CONFIG',
      }),
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each(['http://ollama.example.test:11434', 'http://127.0.0.1:11435'])(
    'rejects the unauthorized destination %s before fetch',
    (baseUrl) => {
      expect(() => new OllamaModelProvider({ ...config, baseUrl })).toThrow(
        expect.objectContaining({
          name: 'ModelProviderError',
          code: 'DESTINATION_NOT_ALLOWED',
        }),
      );
      expect(mockFetch).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      label: 'only the input token count',
      overrides: { eval_count: undefined },
    },
    {
      label: 'only the output token count',
      overrides: { prompt_eval_count: undefined },
    },
    {
      label: 'neither token count',
      overrides: { prompt_eval_count: undefined, eval_count: undefined },
    },
  ])('maps usage to null with $label', async ({ overrides }) => {
    respondWith(createOllamaResponse(overrides));

    await expect(provider.generate(request)).resolves.toHaveProperty(
      'usage',
      null,
    );
  });

  it('accepts a completed response without done_reason', async () => {
    const response = createOllamaResponse({ done_reason: undefined });
    respondWith(response);

    await expect(provider.generate(request)).resolves.toHaveProperty(
      'content',
      response.message.content,
    );
  });

  it.each([
    { label: 'empty', content: '' },
    { label: 'whitespace-only', content: ' \n\t ' },
  ])('rejects $label response content', async ({ content }) => {
    respondWith(
      createOllamaResponse({ message: { role: 'assistant', content } }),
    );

    await expect(provider.generate(request)).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'INVALID_RESPONSE',
    });
  });

  it.each([
    {
      label: 'an incomplete generation',
      overrides: { done: false },
      code: 'INCOMPLETE_GENERATION',
    },
    {
      label: 'a truncated generation',
      overrides: { done_reason: 'length' },
      code: 'OUTPUT_TRUNCATED',
    },
    {
      label:
        'an incomplete generation even when marked as truncated with blank content',
      overrides: {
        done: false,
        done_reason: 'length',
        message: { role: 'assistant', content: '' },
      },
      code: 'INCOMPLETE_GENERATION',
    },
    {
      label: 'a truncated generation with blank content',
      overrides: {
        done_reason: 'length',
        message: { role: 'assistant', content: '' },
      },
      code: 'OUTPUT_TRUNCATED',
    },
  ])('rejects $label', async ({ overrides, code }) => {
    respondWith(createOllamaResponse(overrides));

    await expect(provider.generate(request)).rejects.toMatchObject({
      name: 'ModelProviderError',
      code,
    });
  });

  it.each([
    { label: 'a non-object response', payload: null },
    {
      label: 'a missing model',
      payload: { ...createOllamaResponse(), model: undefined },
    },
    {
      label: 'a non-boolean completion flag',
      payload: { ...createOllamaResponse(), done: 'true' },
    },
    {
      label: 'missing message content on an incomplete generation',
      payload: {
        ...createOllamaResponse({ done: false }),
        message: { role: 'assistant' },
      },
    },
    {
      label: 'a negative token count on a truncated generation',
      payload: createOllamaResponse({ done_reason: 'length', eval_count: -1 }),
    },
  ])('rejects an invalid response with $label', async ({ payload }) => {
    respondWith(payload);

    await expect(provider.generate(request)).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'INVALID_RESPONSE',
    });
  });

  it('rejects malformed JSON', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response('{', { headers: { 'Content-Type': 'application/json' } }),
    );

    await expect(provider.generate(request)).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'INVALID_RESPONSE',
    });
  });
});
