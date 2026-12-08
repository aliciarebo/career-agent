import { describe, expect, it } from 'vitest';
import { OllamaResponseSchema } from '../../../../../../src/infrastructure/providers/ollama/schemas/ollama-response.schema.js';

const minimalResponse = {
  model: 'synthetic-model',
  message: { role: 'assistant', content: 'Synthetic reply' },
  done: true,
};

describe('OllamaResponseSchema', () => {
  it('rejects a null response', () => {
    expect(OllamaResponseSchema.safeParse(null).success).toBe(false);
  });

  it('accepts a minimal response with optional fields omitted', () => {
    expect(OllamaResponseSchema.parse(minimalResponse)).toStrictEqual(
      minimalResponse,
    );
  });

  it('accepts a complete response with every optional field present', () => {
    const response = {
      ...minimalResponse,
      message: { ...minimalResponse.message, thinking: 'Synthetic reasoning' },
      done_reason: 'stop',
      total_duration: 0,
      prompt_eval_count: 0,
      eval_count: 5,
    };

    expect(OllamaResponseSchema.parse(response)).toStrictEqual(response);
  });

  it.each(['model', 'message', 'done'] as const)(
    'rejects a response missing %s',
    (field) => {
      const response: Partial<typeof minimalResponse> = { ...minimalResponse };
      delete response[field];

      expect(OllamaResponseSchema.safeParse(response).success).toBe(false);
    },
  );

  it.each([
    { model: '' },
    { done: 'true' },
    { done_reason: false },
    { message: 'Synthetic reply' },
    { message: { role: 'assistant' } },
    { message: { content: 'Synthetic reply' } },
    { message: { ...minimalResponse.message, role: 42 } },
    { message: { ...minimalResponse.message, content: null } },
    { message: { ...minimalResponse.message, thinking: [] } },
  ])('rejects invalid required or optional fields %j', (overrides) => {
    expect(
      OllamaResponseSchema.safeParse({ ...minimalResponse, ...overrides })
        .success,
    ).toBe(false);
  });

  describe.each(['prompt_eval_count', 'eval_count', 'total_duration'])(
    '%s',
    (field) => {
      it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1, '5', NaN, Infinity])(
        'rejects invalid numeric value %s',
        (value) => {
          expect(
            OllamaResponseSchema.safeParse({
              ...minimalResponse,
              [field]: value,
            }).success,
          ).toBe(false);
        },
      );
    },
  );

  it.each(['prompt_eval_count', 'eval_count'] as const)(
    'accepts %s without the other count',
    (field) => {
      const response = { ...minimalResponse, [field]: Number.MAX_SAFE_INTEGER };

      expect(OllamaResponseSchema.parse(response)).toStrictEqual(response);
    },
  );

  it.each([
    [0, true],
    [1, false],
  ])(
    'validates the combined count at MAX_SAFE_INTEGER plus %s',
    (outputTokens, expected) => {
      expect(
        OllamaResponseSchema.safeParse({
          ...minimalResponse,
          prompt_eval_count: Number.MAX_SAFE_INTEGER,
          eval_count: outputTokens,
        }).success,
      ).toBe(expected);
    },
  );

  it.each([{ done: false }, { done: true, done_reason: 'length' }])(
    'accepts structurally valid generation status %j',
    (status) => {
      const response = { ...minimalResponse, ...status };

      expect(OllamaResponseSchema.parse(response)).toStrictEqual(response);
    },
  );
});
