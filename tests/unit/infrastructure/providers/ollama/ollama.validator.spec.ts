import { describe, expect, it } from 'vitest';
import { ModelProviderError } from '../../../../../src/core/errors/model-provider.error.js';
import type { ModelRequest } from '../../../../../src/core/models/model-request.model.js';
import {
  validateModelRequest,
  validateOllamaCompletion,
  validateOllamaConfig,
  validateOllamaHttpConfig,
  validateOllamaResponse,
} from '../../../../../src/infrastructure/providers/ollama/ollama.validator.js';
import { createOllamaResponse } from '../../../../fixtures/ollama/ollama-response.fixture.js';

function expectSanitizedError(
  action: () => unknown,
  code: ModelProviderError['code'],
  message: string,
) {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(ModelProviderError);
    expect(error).toMatchObject({ name: 'ModelProviderError', code, message });
    expect(error).not.toHaveProperty('cause');
    return;
  }

  throw new Error('Expected validation to throw');
}

describe('validateOllamaConfig', () => {
  const config = {
    baseUrl: 'http://127.0.0.1:11434',
    model: 'synthetic-model',
    timeoutMs: 200,
  };

  it('returns the parsed configuration with a trimmed model name', () => {
    const input = { ...config, model: '  synthetic-model  ' };

    const result = validateOllamaConfig(input);

    expect(result).toStrictEqual(config);
  });

  it.each([
    { baseUrl: 'not-a-url-SYNTHETIC', model: 'synthetic-model' },
    { baseUrl: 'https://example.invalid', model: '   ' },
  ])(
    'reports invalid configuration before applying the destination policy: %j',
    (overrides) => {
      const input = { ...config, ...overrides };

      expectSanitizedError(
        () => validateOllamaConfig(input),
        'INVALID_CONFIG',
        'Invalid Ollama provider configuration.',
      );
    },
  );

  it('rejects a structurally valid but unauthorized origin', () => {
    const input = { ...config, baseUrl: 'http://127.0.0.1:11435' };

    expectSanitizedError(
      () => validateOllamaConfig(input),
      'DESTINATION_NOT_ALLOWED',
      'Ollama provider destination is not allowed.',
    );
  });
});

describe('validateOllamaHttpConfig', () => {
  it('reports invalid configuration before applying the destination policy', () => {
    expectSanitizedError(
      () =>
        validateOllamaHttpConfig({
          baseUrl: 'https://example.invalid',
          timeoutMs: 0,
        }),
      'INVALID_CONFIG',
      'Invalid Ollama provider configuration.',
    );
  });
});

describe('validateModelRequest', () => {
  const request: ModelRequest = {
    messages: [{ role: 'user', content: 'Name a planet.' }],
    temperature: 0,
  };

  it('returns the validated request', () => {
    const result = validateModelRequest(request);

    expect(result).toStrictEqual(request);
  });

  it('rejects invalid generation parameters with a sanitized error', () => {
    const input = { ...request, maxOutputTokens: -1 };

    expectSanitizedError(
      () => validateModelRequest(input),
      'INVALID_REQUEST',
      'Invalid model generation request.',
    );
  });
});

describe('validateOllamaResponse', () => {
  it('validates consumed response fields and strips unknown data', () => {
    const fixture = createOllamaResponse();
    const input: unknown = { ...fixture, metadata: 'SYNTHETIC_METADATA' };

    const result = validateOllamaResponse(input);

    expect(result).toStrictEqual(fixture);
  });

  it('rejects a response with an invalid consumed field', () => {
    const input: unknown = {
      ...createOllamaResponse(),
      eval_count: 'SYNTHETIC_INVALID_COUNT',
    };

    expectSanitizedError(
      () => validateOllamaResponse(input),
      'INVALID_RESPONSE',
      'Invalid Ollama response structure.',
    );
  });
});

describe('validateOllamaCompletion', () => {
  it.each(['stop', undefined])(
    'accepts a completed response with reason %s',
    (done_reason) => {
      const response = createOllamaResponse({ done_reason });

      expect(() => validateOllamaCompletion(response)).not.toThrow();
    },
  );

  it.each([
    {
      done: false,
      done_reason: 'stop',
      code: 'INCOMPLETE_GENERATION',
      message: 'Ollama generation did not complete.',
    },
    {
      done: true,
      done_reason: 'length',
      code: 'OUTPUT_TRUNCATED',
      message: 'Ollama generation exceeded the output token limit.',
    },
  ] satisfies Array<{
    done: boolean;
    done_reason: string;
    code: ModelProviderError['code'];
    message: string;
  }>)(
    'reports $code even with nonblank content',
    ({ done, done_reason, code, message }) => {
      const response = createOllamaResponse({ done, done_reason });

      expectSanitizedError(
        () => validateOllamaCompletion(response),
        code,
        message,
      );
    },
  );

  it.each([
    {
      content: '',
      done: false,
      reason: 'length',
      code: 'INCOMPLETE_GENERATION',
      message: 'Ollama generation did not complete.',
    },
    {
      content: '',
      done: true,
      reason: 'length',
      code: 'OUTPUT_TRUNCATED',
      message: 'Ollama generation exceeded the output token limit.',
    },
    {
      content: '',
      done: true,
      reason: 'stop',
      code: 'INVALID_RESPONSE',
      message: 'Ollama returned empty response content.',
    },
    {
      content: ' \n\t ',
      done: true,
      reason: 'SYNTHETIC_STOP_REASON',
      code: 'INVALID_RESPONSE',
      message: 'Ollama returned empty response content.',
    },
  ] satisfies Array<{
    content: string;
    done: boolean;
    reason: string;
    code: ModelProviderError['code'];
    message: string;
  }>)(
    'reports $code for a blank response (done=$done, reason=$reason)',
    ({ content, done, reason, code, message }) => {
      const response = createOllamaResponse({
        done,
        done_reason: reason,
        message: { role: 'assistant', content },
      });

      expectSanitizedError(
        () => validateOllamaCompletion(response),
        code,
        message,
      );
    },
  );
});
