import { describe, expect, it } from 'vitest';
import { ModelMessageSchema } from '../../../../src/core/schemas/model-message.schema.js';

describe('ModelMessageSchema', () => {
  it.each(['system', 'user', 'assistant'])('accepts the %s role', (role) => {
    const message = { role, content: 'Synthetic message' };

    expect(ModelMessageSchema.parse(message)).toEqual(message);
  });

  it.each(['tool', 'USER', ''])('rejects role %j', (role) => {
    expect(
      ModelMessageSchema.safeParse({ role, content: 'Synthetic message' })
        .success,
    ).toBe(false);
  });

  it.each([42, true, null, undefined, { text: 'Synthetic message' }])(
    'rejects non-string content %j',
    (content) => {
      expect(
        ModelMessageSchema.safeParse({ role: 'user', content }).success,
      ).toBe(false);
    },
  );

  it.each(['', '   ', '\t\n'])('rejects blank content %j', (content) => {
    expect(
      ModelMessageSchema.safeParse({ role: 'user', content }).success,
    ).toBe(false);
  });

  it('preserves leading, trailing, and internal whitespace in valid content', () => {
    const content = ' \tSynthetic\nmessage  ';

    expect(ModelMessageSchema.parse({ role: 'user', content }).content).toBe(
      content,
    );
  });
});
