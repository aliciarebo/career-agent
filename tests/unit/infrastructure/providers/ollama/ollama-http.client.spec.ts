import { describe, expect, it, vi } from 'vitest';
import { OllamaHttpClient } from '../../../../../src/infrastructure/providers/ollama/ollama-http.client.js';

describe('OllamaHttpClient', () => {
  it('should accept a valid transport configuration', () => {
    expect(
      () =>
        new OllamaHttpClient({
          baseUrl: 'http://127.0.0.1:11434',
          timeoutMs: 120_000,
        }),
    ).not.toThrow();
  });

  it('should reject an invalid timeout before making a request', () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    expect(
      () =>
        new OllamaHttpClient({
          baseUrl: 'http://127.0.0.1:11434',
          timeoutMs: 0,
        }),
    ).toThrow(
      expect.objectContaining({
        code: 'INVALID_CONFIG',
      }),
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('should reject an unauthorized destination', () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    expect(
      () =>
        new OllamaHttpClient({
          baseUrl: 'https://example.com',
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
