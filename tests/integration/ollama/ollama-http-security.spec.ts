import { describe, expect, it, vi } from 'vitest';

import { ModelProviderError } from '../../../src/core/errors/model-provider.error.js';
import { createOllamaResponse } from '../../fixtures/ollama/ollama-response.fixture.js';

import { OllamaModelProvider } from '../../../src/infrastructure/providers/ollama/ollama-model.provider.js';

describe('Ollama HTTP security', () => {
  it('should reject requests that exceed the timeout', async () => {
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen3:4b-instruct',
      timeoutMs: 20,
    });

    const mockFetch = vi.fn<typeof fetch>((_input, init) => {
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

    await expect(
      provider.generate({
        messages: [
          {
            role: 'user',
            content: 'Explain Angular.',
          },
        ],
      }),
    ).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'TIMEOUT',
    });

    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it('should cancel oversized response bodies', async () => {
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen3:4b-instruct',
      timeoutMs: 120_000,
    });

    const cancel = vi.fn();

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(5 * 1024 * 1024 + 1));
      },
      cancel,
    });

    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(stream));

    vi.stubGlobal('fetch', mockFetch);

    await expect(
      provider.generate({
        messages: [
          {
            role: 'user',
            content: 'Explain Angular.',
          },
        ],
      }),
    ).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'RESPONSE_TOO_LARGE',
    });

    expect(cancel).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
  });

  it('should sanitize external connection errors', async () => {
    const provider = new OllamaModelProvider({
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen3:4b-instruct',
      timeoutMs: 120_000,
    });

    const sensitiveMarker = 'SYNTHETIC_SECRET_123';

    const externalError = new TypeError(
      `Connection failed: ${sensitiveMarker}`,
      {
        cause: new Error(sensitiveMarker),
      },
    );

    const mockFetch = vi.fn<typeof fetch>().mockRejectedValue(externalError);

    vi.stubGlobal('fetch', mockFetch);

    const generation = provider.generate({
      messages: [
        {
          role: 'user',
          content: 'Explain Angular.',
        },
      ],
    });

    await expect(generation).rejects.toMatchObject({
      name: 'ModelProviderError',
      code: 'CONNECTION_ERROR',
      message: 'Could not communicate with Ollama.',
    });

    await expect(generation).rejects.not.toHaveProperty('cause');

    await expect(generation).rejects.not.toHaveProperty(
      'message',
      expect.stringContaining(sensitiveMarker),
    );

    expect(mockFetch).toHaveBeenCalledOnce();
  });
});

const maxResponseBytes = 5 * 1024 * 1024;
const encoder = new TextEncoder();
const marker = 'SYNTHETIC_HTTP_SECRET';
const request = {
  messages: [{ role: 'user' as const, content: 'Explain Angular.' }],
};

function generateWith(
  mockFetch: ReturnType<typeof vi.fn<typeof fetch>>,
  baseUrl = 'http://127.0.0.1:11434',
) {
  vi.stubGlobal('fetch', mockFetch);
  return new OllamaModelProvider({
    baseUrl,
    model: 'qwen3:4b-instruct',
    timeoutMs: 120_000,
  }).generate(request);
}

function respondWith(response: Response) {
  return vi.fn<typeof fetch>().mockResolvedValueOnce(response);
}

async function expectPublicError(
  generation: ReturnType<typeof generateWith>,
  code: ModelProviderError['code'],
  message: string,
  externalError?: unknown,
) {
  await expect(generation).rejects.toBeInstanceOf(ModelProviderError);
  await expect(generation).rejects.toMatchObject({
    name: 'ModelProviderError',
    code,
    message,
  });
  await expect(generation).rejects.not.toHaveProperty('cause');
  await expect(generation).rejects.not.toHaveProperty(
    'stack',
    expect.stringContaining(marker),
  );
  if (externalError !== undefined) {
    await expect(generation).rejects.not.toBe(externalError);
  }
}

function streamChunks(chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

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
        generateWith(mockFetch),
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
        generateWith(mockFetch, origin),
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

describe('Ollama HTTP timeouts', () => {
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
        generateWith(mockFetch),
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
      const mockFetch = vi
        .fn<typeof fetch>()
        .mockImplementationOnce((_input, init) => {
          const signal = init?.signal;
          expect(signal).toBe(controller.signal);
          const stream = new ReadableStream<Uint8Array>(
            {
              pull(bodyController) {
                expect(signal?.aborted).toBe(false);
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
        generateWith(mockFetch),
        code,
        message,
        streamError,
      );

      expect(timeout).toHaveBeenCalledExactlyOnceWith(120_000);
      expect(mockFetch).toHaveBeenCalledOnce();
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
      generateWith(mockFetch),
      'UNEXPECTED_PROVIDER_ERROR',
      'An unexpected provider error occurred.',
      error,
    );
    expect(mockFetch).toHaveBeenCalledOnce();
  });
});

describe('Ollama response bodies', () => {
  it.each([
    { bytes: maxResponseBytes - 1, contentLength: undefined },
    { bytes: maxResponseBytes, contentLength: String(maxResponseBytes) },
    { bytes: 1024, contentLength: String(maxResponseBytes + 1) },
  ])(
    'accepts $bytes bytes with Content-Length $contentLength',
    async ({ bytes, contentLength }) => {
      const fixture = createOllamaResponse();
      const json = JSON.stringify(fixture);
      const payload = encoder.encode(json.padEnd(bytes));
      expect(payload.byteLength).toBe(bytes);
      const stream = streamChunks([payload]);
      const response = new Response(stream);
      if (contentLength !== undefined) {
        response.headers.set('Content-Length', contentLength);
      }
      const mockFetch = respondWith(response);

      await expect(generateWith(mockFetch)).resolves.toMatchObject({
        content: fixture.message.content,
      });
      expect(mockFetch).toHaveBeenCalledOnce();
      expect(stream.locked).toBe(false);
    },
  );

  it.each([undefined, '1'])(
    'rejects cumulative overflow with Content-Length %s',
    async (contentLength) => {
      const cancel = vi.fn();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(maxResponseBytes / 2));
          controller.enqueue(new Uint8Array(maxResponseBytes / 2));
          controller.enqueue(new Uint8Array(1));
        },
        cancel,
      });
      const response = new Response(stream);
      if (contentLength !== undefined) {
        response.headers.set('Content-Length', contentLength);
      }
      const mockFetch = respondWith(response);

      await expectPublicError(
        generateWith(mockFetch),
        'RESPONSE_TOO_LARGE',
        'Ollama response exceeded the allowed size.',
      );
      expect(mockFetch).toHaveBeenCalledOnce();
      expect(cancel).toHaveBeenCalledOnce();
      expect(stream.locked).toBe(false);
    },
  );

  it('reassembles UTF-8 characters and emoji split across chunks', async () => {
    const content = 'S\u00ED, \u20AC \u{1F680}';
    const json = JSON.stringify(
      createOllamaResponse({ message: { role: 'assistant', content } }),
    );
    const stream = streamChunks(
      Array.from(encoder.encode(json), (byte) => Uint8Array.of(byte)),
    );
    const mockFetch = respondWith(new Response(stream));

    await expect(generateWith(mockFetch)).resolves.toMatchObject({ content });
    expect(mockFetch).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
  });

  it.each([
    { name: 'a null body', body: () => null },
    { name: 'an empty stream', body: () => streamChunks([]) },
    {
      name: 'malformed JSON',
      body: () => streamChunks([encoder.encode(`{"content":"${marker}`)]),
    },
  ])('sanitizes invalid JSON from $name', async ({ body }) => {
    const stream = body();
    const mockFetch = respondWith(new Response(stream));

    await expectPublicError(
      generateWith(mockFetch),
      'INVALID_RESPONSE',
      'Invalid JSON response from Ollama.',
    );
    expect(mockFetch).toHaveBeenCalledOnce();
    if (stream) {
      expect(stream.locked).toBe(false);
    }
  });

  it('sanitizes a stream-reading failure after a partial read and releases its lock', async () => {
    const error = new TypeError(marker, { cause: new Error(marker) });
    const stream = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          controller.enqueue(encoder.encode('{'));
        },
        pull(controller) {
          controller.error(error);
        },
      },
      { highWaterMark: 0 },
    );
    const mockFetch = respondWith(new Response(stream));

    await expectPublicError(
      generateWith(mockFetch),
      'CONNECTION_ERROR',
      'Could not read the Ollama response body.',
      error,
    );
    expect(mockFetch).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
  });

  it.each([
    {
      name: 'HTTP failure',
      status: 503,
      code: 'HTTP_ERROR',
      message: 'Ollama request failed: HTTP 503',
    },
    {
      name: 'size overflow',
      status: 200,
      code: 'RESPONSE_TOO_LARGE',
      message: 'Ollama response exceeded the allowed size.',
    },
  ] as const)(
    'preserves $name when cancelling rejects or never settles',
    async ({ status, code, message }) => {
      const cancellationError = new Error(marker);
      for (const cancelBody of [
        () => Promise.reject(cancellationError),
        () => new Promise<void>(() => {}),
      ]) {
        const cancel = vi.fn(cancelBody);
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            if (status === 200) {
              controller.enqueue(new Uint8Array(maxResponseBytes + 1));
            }
          },
          cancel,
        });
        const mockFetch = respondWith(new Response(stream, { status }));

        await expectPublicError(
          generateWith(mockFetch),
          code,
          message,
          cancellationError,
        );
        expect(mockFetch).toHaveBeenCalledOnce();
        expect(cancel).toHaveBeenCalledOnce();
        expect(stream.locked).toBe(false);
      }
    },
  );
});

describe('Ollama transport error sanitization', () => {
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
      generateWith(mockFetch),
      'UNEXPECTED_PROVIDER_ERROR',
      'An unexpected provider error occurred.',
      error,
    );
    expect(mockFetch).toHaveBeenCalledOnce();
  });
});
