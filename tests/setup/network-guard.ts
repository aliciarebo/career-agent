import { afterEach, beforeEach, vi } from 'vitest';

const blockedFetch: typeof fetch = async () => {
  throw new Error('TEST_NETWORK_BLOCKED');
};

globalThis.fetch = blockedFetch;

beforeEach(() => {
  globalThis.fetch = blockedFetch;
});

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = blockedFetch;
});
