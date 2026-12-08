import process from 'node:process';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';

import { createOllamaResponse } from '../../fixtures/ollama/ollama-response.fixture.js';

describe('CareerAgent CLI', { concurrent: false }, () => {
  const sensitiveMarker = 'SYNTHETIC_SECRET_123';
  const mockFetch = vi.fn<typeof fetch>();
  let originalExitCode: typeof process.exitCode;
  let consoleLog: MockInstance<typeof console.log>;
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(() => {
    vi.resetModules();

    originalExitCode = process.exitCode;
    process.exitCode = undefined;

    consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch.mockReset();
    mockFetch.mockRejectedValue(new Error('Unexpected fetch call'));
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function runCli() {
    // The entry point awaits generation at module scope.
    await import('../../../src/index.js');
    expect(mockFetch).toHaveBeenCalledOnce();
  }

  function expectFailure(errorCalls: string[][]) {
    expect(consoleError.mock.calls).toEqual(errorCalls);
    expect(consoleLog).not.toHaveBeenCalled();
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
      sensitiveMarker,
    );
    expect(process.exitCode).toBe(1);
  }

  it('should display the generated response', async () => {
    const ollamaResponse = createOllamaResponse();
    mockFetch.mockResolvedValueOnce(Response.json(ollamaResponse));

    await runCli();

    expect(consoleLog).toHaveBeenCalledWith(
      'Response:',
      ollamaResponse.message.content,
    );
    expect(consoleLog).toHaveBeenCalledWith('Provider:', 'ollama');
    expect(consoleLog).toHaveBeenCalledWith('Model:', ollamaResponse.model);
    expect(consoleLog).toHaveBeenCalledWith(
      'Duration (ms):',
      expect.any(Number),
    );
    const duration: unknown = consoleLog.mock.calls.find(
      ([label]) => label === 'Duration (ms):',
    )?.[1];
    expect(Number.isFinite(duration)).toBe(true);
    expect(duration).toBeGreaterThanOrEqual(0);
    expect(consoleLog).toHaveBeenCalledWith('Token usage:', {
      inputTokens: 30,
      outputTokens: 10,
      totalTokens: 40,
    });
    expect(consoleError).not.toHaveBeenCalled();
    expect(process.exitCode ?? 0).toBe(0);
  });

  it('should display null token usage when Ollama omits the counts', async () => {
    const {
      prompt_eval_count: _promptEvalCount,
      eval_count: _evalCount,
      ...response
    } = createOllamaResponse();
    mockFetch.mockResolvedValueOnce(Response.json(response));

    await runCli();

    expect(consoleLog).toHaveBeenCalledWith(
      'Response:',
      response.message.content,
    );
    expect(consoleLog).toHaveBeenCalledWith('Token usage:', null);
    expect(consoleError).not.toHaveBeenCalled();
    expect(process.exitCode ?? 0).toBe(0);
  });

  it('should handle provider connection errors', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError(sensitiveMarker));

    await runCli();

    expectFailure([
      ['Model error code:', 'CONNECTION_ERROR'],
      ['Message:', 'Could not communicate with Ollama.'],
    ]);
  });

  it.each([
    {
      scenario: 'HTTP errors',
      response: () => new Response(sensitiveMarker, { status: 503 }),
      code: 'HTTP_ERROR',
      message: 'Ollama request failed: HTTP 503',
    },
    {
      scenario: 'invalid response structure',
      response: () =>
        Response.json({ ...createOllamaResponse(), message: sensitiveMarker }),
      code: 'INVALID_RESPONSE',
      message: 'Invalid Ollama response structure.',
    },
    {
      scenario: 'incomplete generation',
      response: () => Response.json(createOllamaResponse({ done: false })),
      code: 'INCOMPLETE_GENERATION',
      message: 'Ollama generation did not complete.',
    },
    {
      scenario: 'truncated generation',
      response: () =>
        Response.json(createOllamaResponse({ done_reason: 'length' })),
      code: 'OUTPUT_TRUNCATED',
      message: 'Ollama generation exceeded the output token limit.',
    },
    {
      scenario: 'responses over the size limit',
      response: () => new Response(sensitiveMarker.padEnd(5 * 1024 * 1024 + 1)),
      code: 'RESPONSE_TOO_LARGE',
      message: 'Ollama response exceeded the allowed size.',
    },
  ])('should handle $scenario', async ({ response, code, message }) => {
    mockFetch.mockResolvedValueOnce(response());

    await runCli();

    expectFailure([
      ['Model error code:', code],
      ['Message:', message],
    ]);
  });

  it('should handle unexpected errors safely', async () => {
    mockFetch.mockRejectedValueOnce(new Error(sensitiveMarker));

    await runCli();

    expectFailure([['An unexpected error occurred.']]);
  });
});
