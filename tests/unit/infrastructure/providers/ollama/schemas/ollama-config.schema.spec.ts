import { describe, expect, it } from 'vitest';
import { OllamaConfigSchema } from '../../../../../../src/infrastructure/providers/ollama/schemas/ollama-config.schema.js';
import { isAllowedOllamaDestination } from '../../../../../../src/infrastructure/providers/ollama/security/ollama-destination.policy.js';

const config = {
  baseUrl: 'http://127.0.0.1:11434',
  model: 'synthetic-model',
  timeoutMs: 1000,
};

describe('OllamaConfigSchema', () => {
  it('accepts valid configuration and trims the model name', () => {
    expect(
      OllamaConfigSchema.parse({ ...config, model: ' \tsynthetic-model\n' }),
    ).toStrictEqual(config);
  });

  it.each([
    'not a URL',
    '/relative',
    'ftp://127.0.0.1:11434/',
    'http://synthetic@127.0.0.1:11434/',
    'http://:synthetic@127.0.0.1:11434/',
    'http://127.0.0.1:11434/?key=value',
    'http://127.0.0.1:11434/?',
    'http://127.0.0.1:11434/#section',
    'http://127.0.0.1:11434/#',
    'http://127.0.0.1:11434/api/../chat',
  ])('rejects invalid base URL %j', (baseUrl) => {
    expect(OllamaConfigSchema.safeParse({ ...config, baseUrl }).success).toBe(
      false,
    );
  });

  it('accepts a path that normalizes to the root', () => {
    const baseUrl = 'http://127.0.0.1:11434/synthetic/..';

    expect(OllamaConfigSchema.safeParse({ ...config, baseUrl }).success).toBe(
      true,
    );
  });

  it('accepts a well-formed URL that the destination policy rejects', () => {
    const parsed = OllamaConfigSchema.parse({
      ...config,
      baseUrl: 'https://ollama.example.test/',
    });

    expect(isAllowedOllamaDestination(parsed.baseUrl)).toBe(false);
  });

  it.each(['', ' \t\n'])('rejects an empty model name %j', (model) => {
    expect(OllamaConfigSchema.safeParse({ ...config, model }).success).toBe(
      false,
    );
  });

  it.each([1, 2_147_483_647])('accepts timeout boundary %s', (timeoutMs) => {
    expect(OllamaConfigSchema.parse({ ...config, timeoutMs }).timeoutMs).toBe(
      timeoutMs,
    );
  });

  it.each([0, -1, 2_147_483_648, 1.5, '1000', null, NaN, Infinity, -Infinity])(
    'rejects invalid timeout %s',
    (timeoutMs) => {
      expect(
        OllamaConfigSchema.safeParse({ ...config, timeoutMs }).success,
      ).toBe(false);
    },
  );
});
