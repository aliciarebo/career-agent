import { describe, expect, it } from 'vitest';
import { ModelProviderError } from '../../../../src/core/errors/model-provider.error.js';

describe('ModelProviderError', () => {
  it('extends Error and exposes its name, code, and message', () => {
    const error = new ModelProviderError('TIMEOUT', 'Synthetic timeout');

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ModelProviderError');
    expect(error.code).toBe('TIMEOUT');
    expect(error.message).toBe('Synthetic timeout');
  });

  it('preserves the original cause', () => {
    const cause = new Error('Synthetic underlying failure');
    const error = new ModelProviderError(
      'CONNECTION_ERROR',
      'Synthetic failure',
      {
        cause,
      },
    );

    expect(error.cause).toBe(cause);
  });

  it('does not expose a cause when constructed without options', () => {
    const error = new ModelProviderError(
      'INVALID_REQUEST',
      'Synthetic request',
    );

    expect(error).not.toHaveProperty('cause');
  });
});
