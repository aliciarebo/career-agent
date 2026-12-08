import { describe, expect, it, vi } from 'vitest';

import { ModelProviderError } from '../../../../../src/core/errors/model-provider.error.js';
import {
  executeWith,
  expectPublicError,
  marker,
  respondWith,
} from '../../../../helpers/ollama-http-test.helpers.js';

describe('Ollama HTTP transport', () => {
  it.each([302, 404, 503])(
    'reports HTTP %i and cancels the unread body',
    async (status) => {
      const pull = vi.fn();
      const cancel = vi.fn();
      const stream = new ReadableStream<Uint8Array>(
        { pull, cancel },
        { highWaterMark: 0 },
      );
      const mockFetch = respondWith(
        new Response(stream, { status, statusText: marker }),
      );

      await expectPublicError(
        executeWith(mockFetch),
        'HTTP_ERROR',
        `Ollama request failed: HTTP ${status}`,
      );

      expect(mockFetch).toHaveBeenCalledOnce();
      expect(pull).not.toHaveBeenCalled();
      expect(cancel).toHaveBeenCalledOnce();
      expect(stream.locked).toBe(false);
    },
  );

  it.each(['http://127.0.0.1:11434', 'http://[::1]:11434'])(
    'requests only %s/api/chat and maps a simulated redirect rejection',
    async (origin) => {
      const redirectError = new TypeError('Redirect rejected', {
        cause: new Error(marker),
      });
      const mockFetch = vi
        .fn<typeof fetch>()
        .mockRejectedValueOnce(redirectError);

      await expectPublicError(
        executeWith(mockFetch, origin),
        'CONNECTION_ERROR',
        'Could not communicate with Ollama.',
        redirectError,
      );

      expect(mockFetch).toHaveBeenCalledExactlyOnceWith(
        new URL('/api/chat', origin),
        expect.objectContaining({
          method: 'POST',
          redirect: 'error',
        }),
      );
      expect(mockFetch.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    },
  );
});

describe('Ollama transport error sanitization', () => {
  it('replaces an external connection error and its nested cause', async () => {
    const error = new TypeError(marker, { cause: new Error(marker) });
    const mockFetch = vi.fn<typeof fetch>().mockRejectedValueOnce(error);

    await expectPublicError(
      executeWith(mockFetch),
      'CONNECTION_ERROR',
      'Could not communicate with Ollama.',
      error,
    );
    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it.each([
    {
      name: 'ordinary Error',
      error: new Error(marker, {
        cause: new Error('Nested failure', { cause: new Error(marker) }),
      }),
    },
    { name: 'string rejection', error: marker },
    {
      name: 'object rejection',
      error: { message: marker, cause: { message: marker } },
    },
    {
      name: 'external HTTP_ERROR',
      error: new ModelProviderError('HTTP_ERROR', marker, {
        cause: new Error(marker),
      }),
    },
    {
      name: 'external RESPONSE_TOO_LARGE',
      error: new ModelProviderError('RESPONSE_TOO_LARGE', marker, {
        cause: new Error(marker),
      }),
    },
  ])('replaces $name with a sanitized public error', async ({ error }) => {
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
