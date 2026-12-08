import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const INVALID_URL = 'not-a-valid-url';
const initialFetch = globalThis.fetch;

describe('Network guard', () => {
  beforeAll(async () => {
    await expect(fetch(INVALID_URL)).rejects.toThrow('TEST_NETWORK_BLOCKED');
  });

  afterAll(async () => {
    expect(globalThis.fetch).toBe(initialFetch);

    await expect(fetch(INVALID_URL)).rejects.toThrow('TEST_NETWORK_BLOCKED');
  });

  it('should block fetch captured during module initialization', async () => {
    await expect(initialFetch(INVALID_URL)).rejects.toThrow(
      'TEST_NETWORK_BLOCKED',
    );
  });

  it('should block unstubbed fetch requests', async () => {
    await expect(fetch(INVALID_URL)).rejects.toThrow('TEST_NETWORK_BLOCKED');
  });

  it('should allow explicit fetch mocks', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('Synthetic response'));

    vi.stubGlobal('fetch', mockFetch);

    const response = await fetch(INVALID_URL);

    expect(await response.text()).toBe('Synthetic response');
    expect(mockFetch).toHaveBeenCalledOnce();
  });

  it('should restore the network guard between tests', async () => {
    expect(globalThis.fetch).toBe(initialFetch);

    await expect(fetch(INVALID_URL)).rejects.toThrow('TEST_NETWORK_BLOCKED');
  });

  it('should allow a mock in the final test', () => {
    const mockFetch = vi.fn<typeof fetch>();

    vi.stubGlobal('fetch', mockFetch);

    expect(globalThis.fetch).toBe(mockFetch);
  });
});
