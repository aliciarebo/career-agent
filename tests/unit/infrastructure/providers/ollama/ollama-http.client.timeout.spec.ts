import { describe, expect, it, vi } from 'vitest';

import { OllamaHttpClient } from '../../../../../src/infrastructure/providers/ollama/ollama-http.client.js';
import {
  executeWith,
  expectPublicError,
  marker,
  request,
} from '../../../../helpers/ollama-http-test.helpers.js';

describe('Ollama native timeout', () => {
  it('aborts the fetch through the native AbortSignal.timeout', async () => {
    const client = new OllamaHttpClient({
      baseUrl: 'http://127.0.0.1:11434',
      timeoutMs: 20,
    });

    const mockFetch = vi
      .fn<typeof fetch>()
      .mockImplementationOnce((_input, init) => {
        return new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;

          if (!signal) {
            reject(new Error('Missing abort signal'));
            return;
          }

          const rejectOnAbort = () => {
            const reason: unknown = signal.reason;
            reject(
              reason instanceof Error
                ? reason
                : new Error('Expected an Error as the native abort reason'),
            );
          };

          if (signal.aborted) {
            rejectOnAbort();
            return;
          }

          signal.addEventListener('abort', rejectOnAbort, {
            once: true,
          });
        });
      });

    vi.stubGlobal('fetch', mockFetch);

    await expectPublicError(
      client.executeRequest(request),
      'TIMEOUT',
      'Ollama request exceeded 20 ms.',
    );

    expect(mockFetch).toHaveBeenCalledOnce();
    const signal = mockFetch.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(true);
    expect(signal?.reason).toMatchObject({ name: 'TimeoutError' });
  });
});

describe('Ollama HTTP timeouts', () => {
  it('sanitizes a non-timeout abort as an unexpected provider error', async () => {
    const controller = new AbortController();
    const error = new DOMException(marker, 'AbortError');
    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(controller.signal);
    const mockFetch = vi.fn<typeof fetch>().mockImplementationOnce(() => {
      controller.abort(error);
      return Promise.reject(error);
    });

    await expectPublicError(
      executeWith(mockFetch),
      'UNEXPECTED_PROVIDER_ERROR',
      'An unexpected provider error occurred.',
      error,
    );
    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it.each([
    {
      name: 'the signal reason',
      error: undefined,
      code: 'TIMEOUT',
      message: 'Ollama request exceeded 120000 ms.',
    },
    {
      name: 'an AbortError with arbitrary text',
      error: new DOMException(marker, 'AbortError'),
      code: 'TIMEOUT',
      message: 'Ollama request exceeded 120000 ms.',
    },
    {
      name: 'a TimeoutError with arbitrary text',
      error: new DOMException(marker, 'TimeoutError'),
      code: 'TIMEOUT',
      message: 'Ollama request exceeded 120000 ms.',
    },
    {
      name: 'an unrelated ordinary error',
      error: new Error(`TimeoutError: ${marker}`),
      code: 'UNEXPECTED_PROVIDER_ERROR',
      message: 'An unexpected provider error occurred.',
    },
    {
      name: 'an unrelated TypeError',
      error: new TypeError(`The operation timed out: ${marker}`),
      code: 'CONNECTION_ERROR',
      message: 'Could not communicate with Ollama.',
    },
  ] as const)(
    'classifies $name when the signal expires before headers',
    async ({ error, code, message }) => {
      const controller = new AbortController();
      const reason = new DOMException(marker, 'TimeoutError');
      const timeout = vi
        .spyOn(AbortSignal, 'timeout')
        .mockReturnValue(controller.signal);
      const mockFetch = vi.fn<typeof fetch>().mockImplementationOnce(() => {
        controller.abort(reason);
        return Promise.reject(error ?? reason);
      });

      await expectPublicError(
        executeWith(mockFetch),
        code,
        message,
        error ?? reason,
      );

      expect(timeout).toHaveBeenCalledExactlyOnceWith(120_000);
      expect(mockFetch).toHaveBeenCalledExactlyOnceWith(
        expect.any(URL),
        expect.objectContaining({ signal: controller.signal }),
      );
    },
  );

  it.each([
    {
      name: 'the fetch signal reason',
      unrelated: false,
      code: 'TIMEOUT',
      message: 'Ollama request exceeded 120000 ms.',
    },
    {
      name: 'an unrelated stream error',
      unrelated: true,
      code: 'CONNECTION_ERROR',
      message: 'Could not read the Ollama response body.',
    },
  ] as const)(
    'classifies $name during a body read after headers',
    async ({ unrelated, code, message }) => {
      const controller = new AbortController();
      const timeout = vi
        .spyOn(AbortSignal, 'timeout')
        .mockReturnValueOnce(controller.signal);
      const reason = new DOMException(marker, 'TimeoutError');
      const streamError = unrelated
        ? new TypeError(`TimeoutError: ${marker}`)
        : reason;
      let abortedBeforeReading: boolean | undefined;
      const mockFetch = vi
        .fn<typeof fetch>()
        .mockImplementationOnce((_input, init) => {
          const signal = init?.signal;
          const stream = new ReadableStream<Uint8Array>(
            {
              pull(bodyController) {
                abortedBeforeReading = signal?.aborted;
                signal?.addEventListener(
                  'abort',
                  () => bodyController.error(streamError),
                  { once: true },
                );
                controller.abort(reason);
              },
            },
            { highWaterMark: 0 },
          );
          return Promise.resolve(new Response(stream));
        });

      await expectPublicError(
        executeWith(mockFetch),
        code,
        message,
        streamError,
      );

      expect(timeout).toHaveBeenCalledExactlyOnceWith(120_000);
      expect(mockFetch).toHaveBeenCalledExactlyOnceWith(
        expect.any(URL),
        expect.objectContaining({ signal: controller.signal }),
      );
      expect(abortedBeforeReading).toBe(false);
      const response: unknown = await mockFetch.mock.results[0]?.value;
      if (!(response instanceof Response)) {
        throw new Error('Expected fetch to resolve to a Response');
      }
      expect(response.body?.locked).toBe(false);
    },
  );

  it('does not classify a TimeoutError as a timeout while the request signal is active', async () => {
    const error = new DOMException(marker, 'TimeoutError');
    const mockFetch = vi.fn<typeof fetch>().mockRejectedValueOnce(error);

    await expectPublicError(
      executeWith(mockFetch),
      'UNEXPECTED_PROVIDER_ERROR',
      'An unexpected provider error occurred.',
      error,
    );
    expect(mockFetch).toHaveBeenCalledOnce();
  });
});
