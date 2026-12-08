import { describe, expect, it } from 'vitest';
import { ModelRequestSchema } from '../../../../src/core/schemas/model-request.schema.js';

const userMessage = { role: 'user', content: 'Synthetic prompt' } as const;
const assistantMessage = {
  role: 'assistant',
  content: 'Synthetic reply',
} as const;
const requiredFields = { messages: [userMessage] };

describe('ModelRequestSchema', () => {
  it('accepts a request with only the required fields', () => {
    expect(ModelRequestSchema.parse(requiredFields)).toStrictEqual(
      requiredFields,
    );
  });

  it('accepts a request with both optional fields', () => {
    const request = {
      messages: [userMessage, assistantMessage],
      temperature: 0.5,
      maxOutputTokens: 128,
    };

    expect(ModelRequestSchema.parse(request)).toStrictEqual(request);
  });

  it('accepts explicitly undefined optional fields', () => {
    const request = {
      ...requiredFields,
      temperature: undefined,
      maxOutputTokens: undefined,
    };

    expect(ModelRequestSchema.parse(request)).toStrictEqual(request);
  });

  it.each([{}, { messages: [] }])(
    'rejects requests without messages %j',
    (request) => {
      expect(ModelRequestSchema.safeParse(request).success).toBe(false);
    },
  );

  it.each([
    [{ role: 'tool', content: 'Synthetic reply' }, 'role'],
    [{ role: 'assistant', content: 42 }, 'content'],
    [{ role: 'assistant', content: ' \t' }, 'content'],
  ])('rejects invalid nested message %j', (message, field) => {
    const result = ModelRequestSchema.safeParse({
      messages: [userMessage, message],
    });

    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual([
      'messages',
      1,
      field,
    ]);
  });

  it.each([0, 2])('accepts temperature boundary %s', (temperature) => {
    expect(
      ModelRequestSchema.parse({ ...requiredFields, temperature }).temperature,
    ).toBe(temperature);
  });

  it.each([-0.01, 2.01, '1', null, NaN, Infinity, -Infinity])(
    'rejects invalid temperature %s',
    (temperature) => {
      expect(
        ModelRequestSchema.safeParse({ ...requiredFields, temperature })
          .success,
      ).toBe(false);
    },
  );

  it.each([1, Number.MAX_SAFE_INTEGER])(
    'accepts positive safe integer token limit %s',
    (maxOutputTokens) => {
      expect(
        ModelRequestSchema.parse({ ...requiredFields, maxOutputTokens })
          .maxOutputTokens,
      ).toBe(maxOutputTokens);
    },
  );

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '128', NaN, Infinity])(
    'rejects invalid token limit %s',
    (maxOutputTokens) => {
      expect(
        ModelRequestSchema.safeParse({ ...requiredFields, maxOutputTokens })
          .success,
      ).toBe(false);
    },
  );

  it('accepts a readonly input array and freezes the parsed message array', () => {
    const input = [userMessage, assistantMessage] as const;
    const { messages } = ModelRequestSchema.parse({ messages: input });

    expect(messages).toEqual(input);
    expect(Object.isFrozen(messages)).toBe(true);
    expect(Object.isFrozen(input)).toBe(false);
  });
});
