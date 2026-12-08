import { describe, expect, it, vi } from 'vitest';
import { OllamaHttpClient } from '../../../../../src/infrastructure/providers/ollama/ollama-http.client.js';
import type { OllamaRequest } from '../../../../../src/infrastructure/providers/ollama/ollama-request.model.js';

const request: OllamaRequest = {
  model: 'synthetic-model',
  messages: [{ role: 'user', content: 'Name a planet.' }],
  stream: false,
  think: false,
  options: {},
};

describe('OllamaHttpClient', () => {
  it('should send a request using a directly configured IPv6 destination', async () => {
    const client = new OllamaHttpClient({
      baseUrl: 'http://[::1]:11434',
      timeoutMs: 200,
    });
    const payload = { synthetic: true };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(payload));
    vi.stubGlobal('fetch', fetchMock);

    const result = await client.executeRequest(request);

    expect(result).toStrictEqual(payload);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      new URL('http://[::1]:11434/api/chat'),
      expect.objectContaining({ method: 'POST', redirect: 'error' }),
    );
  });

  it('should retain the validated destination and timeout after the input changes', async () => {
    const config = { baseUrl: 'http://127.0.0.1:11434', timeoutMs: 200 };
    const client = new OllamaHttpClient(config);
    const signal = new AbortController().signal;
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValueOnce(signal);
    const payload = { synthetic: true };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(payload));
    vi.stubGlobal('fetch', fetchMock);

    config.baseUrl = 'https://example.invalid';
    config.timeoutMs = 1;
    const result = await client.executeRequest(request);

    expect(result).toStrictEqual(payload);
    expect(timeout).toHaveBeenCalledExactlyOnceWith(200);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      new URL('http://127.0.0.1:11434/api/chat'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
        signal,
        redirect: 'error',
      },
    );
  });

  it.each([
    'http://synthetic:secret@127.0.0.1:11434',
    'http://127.0.0.1:11434?synthetic=true',
    'http://127.0.0.1:11434#synthetic',
    'http://127.0.0.1:11434/synthetic',
  ])(
    'should reject a malformed transport destination %s before invoking fetch',
    (baseUrl) => {
      const fetchMock = vi.fn<typeof fetch>();
      vi.stubGlobal('fetch', fetchMock);

      expect(() => new OllamaHttpClient({ baseUrl, timeoutMs: 200 })).toThrow(
        expect.objectContaining({ code: 'INVALID_CONFIG' }),
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648])(
    'should reject timeout %s before invoking fetch',
    (timeoutMs) => {
      const fetchMock = vi.fn<typeof fetch>();
      vi.stubGlobal('fetch', fetchMock);

      expect(
        () =>
          new OllamaHttpClient({
            baseUrl: 'http://127.0.0.1:11434',
            timeoutMs,
          }),
      ).toThrow(expect.objectContaining({ code: 'INVALID_CONFIG' }));
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it.each([
    'https://example.invalid',
    'http://ollama.example.test:11434',
    'http://127.0.0.1:11435',
  ])('should reject unauthorized destination %s', (baseUrl) => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    expect(
      () =>
        new OllamaHttpClient({
          baseUrl,
          timeoutMs: 120_000,
        }),
    ).toThrow(
      expect.objectContaining({
        code: 'DESTINATION_NOT_ALLOWED',
      }),
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
