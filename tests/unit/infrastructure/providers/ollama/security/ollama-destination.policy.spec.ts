import { describe, expect, it } from 'vitest';
import { isAllowedOllamaDestination } from '../../../../../../src/infrastructure/providers/ollama/security/ollama-destination.policy.js';

describe('isAllowedOllamaDestination', () => {
  it.each(['http://127.0.0.1:11434', 'http://[::1]:11434'])(
    'permits loopback origin %s',
    (url) => {
      expect(isAllowedOllamaDestination(url)).toBe(true);
    },
  );

  it.each([
    'HTTP://127.0.0.1:011434/',
    'http://127.1:11434/',
    'http://2130706433:11434/',
    'http://0x7f000001:11434/',
    'http://[0:0:0:0:0:0:0:1]:11434/',
  ])('permits %s after origin normalization', (url) => {
    expect(isAllowedOllamaDestination(url)).toBe(true);
  });

  it.each([
    'http://localhost:11434/',
    'http://ollama.example.test:11434/',
    'http://192.0.2.1:11434/',
    'http://[2001:db8::1]:11434/',
    'http://127.0.0.2:11434/',
    'http://[::ffff:127.0.0.1]:11434/',
    'http://127.0.0.1/',
    'http://[::1]:11435/',
    'https://127.0.0.1:11434/',
    'ws://127.0.0.1:11434/',
    'not a URL',
    '//127.0.0.1:11434/',
    'http://[::1:11434/',
    'http://127.0.0.1:11434@ollama.example.test:11434/',
    'http://127.0.0.1.example.test:11434/',
    'http://ollama.example.test:11434/#http://127.0.0.1:11434',
  ])('rejects %s', (url) => {
    expect(isAllowedOllamaDestination(url)).toBe(false);
  });

  it('evaluates the origin independently of the path, query, and fragment', () => {
    expect(
      isAllowedOllamaDestination(
        'http://127.0.0.1:11434/synthetic?key=value#section',
      ),
    ).toBe(true);
  });
});
