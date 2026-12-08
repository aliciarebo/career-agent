import { describe, expect, it } from 'vitest';
import type { ModelRequest } from '../../../../../src/core/models/model-request.model.js';
import {
  buildOllamaRequest,
  mapOllamaResponse,
} from '../../../../../src/infrastructure/providers/ollama/ollama.mapper.js';
import { createOllamaResponse } from '../../../../fixtures/ollama/ollama-response.fixture.js';

describe('buildOllamaRequest', () => {
  const messages: ModelRequest['messages'] = [
    { role: 'system', content: 'Answer briefly.' },
    { role: 'user', content: '  Name a planet.\n' },
    { role: 'assistant', content: 'Mars.' },
    { role: 'user', content: 'Name another.' },
  ];

  it.each([
    { parameters: {}, options: {} },
    {
      parameters: { temperature: undefined, maxOutputTokens: undefined },
      options: {},
    },
    {
      parameters: { temperature: 0, maxOutputTokens: 1 },
      options: { temperature: 0, num_predict: 1 },
    },
    {
      parameters: { temperature: 0, maxOutputTokens: Number.MAX_SAFE_INTEGER },
      options: { temperature: 0, num_predict: Number.MAX_SAFE_INTEGER },
    },
    { parameters: { temperature: 0 }, options: { temperature: 0 } },
    { parameters: { maxOutputTokens: 25 }, options: { num_predict: 25 } },
    {
      parameters: { temperature: 0.5, maxOutputTokens: 25 },
      options: { temperature: 0.5, num_predict: 25 },
    },
  ])('maps generation parameters $parameters', ({ parameters, options }) => {
    const request = { messages, ...parameters };

    const result = buildOllamaRequest(request, 'synthetic-model');

    expect(result).toStrictEqual({
      model: 'synthetic-model',
      messages: [
        { role: 'system', content: 'Answer briefly.' },
        { role: 'user', content: '  Name a planet.\n' },
        { role: 'assistant', content: 'Mars.' },
        { role: 'user', content: 'Name another.' },
      ],
      stream: false,
      think: false,
      options,
    });
  });
});

describe('mapOllamaResponse', () => {
  it('maps response content, elapsed milliseconds, and complete token usage', () => {
    const response = createOllamaResponse({
      message: {
        role: 'assistant',
        content: '  Mars.\n',
        thinking: 'Synthetic reasoning',
      },
      prompt_eval_count: 7,
      eval_count: 3,
    });

    const result = mapOllamaResponse(response, 42);

    expect(result).toStrictEqual({
      content: response.message.content,
      model: response.model,
      provider: 'ollama',
      durationMs: 42,
      usage: { inputTokens: 7, outputTokens: 3, totalTokens: 10 },
    });
  });

  it.each([{ prompt_eval_count: 7 }, { eval_count: 3 }, {}])(
    'returns null usage for incomplete token counts %j',
    (counts) => {
      const response = {
        model: 'synthetic-model',
        message: { role: 'assistant', content: 'Mars.' },
        done: true,
        ...counts,
      };

      const result = mapOllamaResponse(response, 42);

      expect(result.usage).toBeNull();
    },
  );
});
