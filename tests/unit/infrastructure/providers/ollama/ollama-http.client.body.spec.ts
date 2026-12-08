import { describe, expect, it, vi } from 'vitest';

import {
  executeWith,
  expectPublicError,
  marker,
  respondWith,
} from '../../../../helpers/ollama-http-test.helpers.js';

const maxResponseBytes = 5 * 1024 * 1024;
const encoder = new TextEncoder();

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

describe('Ollama response bodies', () => {
  it('sanitizes an unexpected body stream error and releases the reader lock', async () => {
    const error = new Error(marker, { cause: new Error(marker) });
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          controller.error(error);
        },
      },
      { highWaterMark: 0 },
    );
    const mockFetch = respondWith(new Response(stream));

    await expectPublicError(
      executeWith(mockFetch),
      'UNEXPECTED_PROVIDER_ERROR',
      'An unexpected provider error occurred.',
      error,
    );
    expect(mockFetch).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
  });

  it.each([
    { bytes: maxResponseBytes - 1, contentLength: undefined },
    { bytes: maxResponseBytes, contentLength: String(maxResponseBytes) },
    { bytes: 1024, contentLength: String(maxResponseBytes + 1) },
  ])(
    'accepts $bytes bytes with Content-Length $contentLength',
    async ({ bytes, contentLength }) => {
      const fixture = { synthetic: true };
      const json = JSON.stringify(fixture);
      const payload = encoder.encode(json.padEnd(bytes));
      expect(payload.byteLength).toBe(bytes);
      const stream = streamChunks([payload]);
      const response = new Response(stream);
      if (contentLength !== undefined) {
        response.headers.set('Content-Length', contentLength);
      }
      const mockFetch = respondWith(response);

      await expect(executeWith(mockFetch)).resolves.toStrictEqual(fixture);
      expect(mockFetch).toHaveBeenCalledOnce();
      expect(stream.locked).toBe(false);
    },
  );

  it.each([
    { name: 'a single chunk', singleChunk: true, contentLength: undefined },
    {
      name: 'cumulative chunks without a header',
      singleChunk: false,
      contentLength: undefined,
    },
    {
      name: 'cumulative chunks with an understated header',
      singleChunk: false,
      contentLength: '1',
    },
  ])(
    'rejects byte overflow from $name',
    async ({ singleChunk, contentLength }) => {
      const json = JSON.stringify(
        '\u00e9'.repeat(maxResponseBytes / 2 - 1) + 'a',
      );
      const bytes = encoder.encode(json);
      expect(json.length).toBeLessThan(maxResponseBytes);
      expect(bytes.byteLength).toBe(maxResponseBytes + 1);
      const chunks = singleChunk
        ? [bytes]
        : [
            bytes.subarray(0, maxResponseBytes / 2),
            bytes.subarray(maxResponseBytes / 2, maxResponseBytes),
            bytes.subarray(maxResponseBytes),
          ];
      const cancel = vi.fn();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) {
            controller.enqueue(chunk);
          }
        },
        cancel,
      });
      const response = new Response(stream);
      if (contentLength !== undefined) {
        response.headers.set('Content-Length', contentLength);
      }
      const mockFetch = respondWith(response);

      await expectPublicError(
        executeWith(mockFetch),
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
    const payload = { message: { content }, synthetic: true };
    const json = JSON.stringify(payload);
    const stream = streamChunks(
      Array.from(encoder.encode(json), (byte) => Uint8Array.of(byte)),
    );
    const mockFetch = respondWith(new Response(stream));

    await expect(executeWith(mockFetch)).resolves.toStrictEqual(payload);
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
      executeWith(mockFetch),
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
      executeWith(mockFetch),
      'CONNECTION_ERROR',
      'Could not read the Ollama response body.',
      error,
    );
    expect(mockFetch).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
  });

  describe.each([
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
  ] as const)('$name during cancellation', ({ status, code, message }) => {
    it.each(['rejects', 'remains pending'] as const)(
      'preserves the original error when cancellation %s',
      async (mode) => {
        const cancellationError = new Error(marker);
        let finishCancellation: (() => void) | undefined;
        const cancellation = new Promise<void>((resolve) => {
          finishCancellation = resolve;
        });
        const cancel = vi.fn(() =>
          mode === 'rejects' ? Promise.reject(cancellationError) : cancellation,
        );
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            if (status === 200) {
              controller.enqueue(new Uint8Array(maxResponseBytes + 1));
            }
          },
          cancel,
        });
        const mockFetch = respondWith(new Response(stream, { status }));

        try {
          await expectPublicError(
            executeWith(mockFetch),
            code,
            message,
            cancellationError,
          );
          expect(mockFetch).toHaveBeenCalledOnce();
          expect(cancel).toHaveBeenCalledOnce();
          expect(stream.locked).toBe(false);
        } finally {
          finishCancellation?.();
        }
      },
    );
  });
});
