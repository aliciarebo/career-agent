import { ModelProviderError } from '../../../core/errors/model-provider.error.js';
import type { OllamaHttpConfig } from './ollama-http-config.model.js';
import type { OllamaRequest } from './ollama-request.model.js';
import { validateOllamaHttpConfig } from './ollama.validator.js';

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

class ResponseSizeLimitError extends Error {
  constructor() {
    super('Response size limit exceeded.');
    this.name = 'ResponseSizeLimitError';
  }
}

export class OllamaHttpClient {
  private readonly config: OllamaHttpConfig;

  constructor(config: OllamaHttpConfig) {
    this.config = validateOllamaHttpConfig(config);
  }

  async executeRequest(body: OllamaRequest): Promise<unknown> {
    const endpoint = this.buildEndpoint();
    const serializedBody = JSON.stringify(body);
    const signal = AbortSignal.timeout(this.config.timeoutMs);

    const response = await this.sendRequest(endpoint, serializedBody, signal);

    if (!response.ok) {
      this.discardResponseBody(response);

      throw new ModelProviderError(
        'HTTP_ERROR',
        `Ollama request failed: HTTP ${response.status}`,
      );
    }

    return this.parseResponse(response, signal);
  }

  private buildEndpoint(): URL {
    return new URL('/api/chat', this.config.baseUrl);
  }

  private async sendRequest(
    endpoint: URL,
    body: string,
    signal: AbortSignal,
  ): Promise<Response> {
    try {
      return await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body,
        signal,
        redirect: 'error',
      });
    } catch (error: unknown) {
      if (this.isTimeoutError(error, signal)) {
        throw new ModelProviderError(
          'TIMEOUT',
          `Ollama request exceeded ${this.config.timeoutMs} ms.`,
        );
      }

      if (error instanceof TypeError) {
        throw new ModelProviderError(
          'CONNECTION_ERROR',
          'Could not communicate with Ollama.',
        );
      }

      throw new ModelProviderError(
        'UNEXPECTED_PROVIDER_ERROR',
        'An unexpected provider error occurred.',
      );
    }
  }

  private async parseResponse(
    response: Response,
    signal: AbortSignal,
  ): Promise<unknown> {
    try {
      const content = await this.readResponseBody(response);
      const data: unknown = JSON.parse(content);

      return data;
    } catch (error: unknown) {
      if (error instanceof ResponseSizeLimitError) {
        throw new ModelProviderError(
          'RESPONSE_TOO_LARGE',
          'Ollama response exceeded the allowed size.',
        );
      }

      if (this.isTimeoutError(error, signal)) {
        throw new ModelProviderError(
          'TIMEOUT',
          `Ollama request exceeded ${this.config.timeoutMs} ms.`,
        );
      }

      if (error instanceof SyntaxError) {
        throw new ModelProviderError(
          'INVALID_RESPONSE',
          'Invalid JSON response from Ollama.',
        );
      }

      if (error instanceof TypeError) {
        throw new ModelProviderError(
          'CONNECTION_ERROR',
          'Could not read the Ollama response body.',
        );
      }

      throw new ModelProviderError(
        'UNEXPECTED_PROVIDER_ERROR',
        'An unexpected provider error occurred.',
      );
    }
  }

  private isTimeoutError(error: unknown, signal: AbortSignal): boolean {
    if (!signal.aborted) {
      return false;
    }

    const reason: unknown = signal.reason;

    if (!(reason instanceof DOMException) || reason.name !== 'TimeoutError') {
      return false;
    }

    return (
      error === reason ||
      (error instanceof DOMException &&
        (error.name === 'TimeoutError' || error.name === 'AbortError'))
    );
  }

  private discardResponseBody(response: Response): void {
    void response.body?.cancel().catch(() => {});
  }

  private async readResponseBody(response: Response): Promise<string> {
    if (!response.body) {
      return '';
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let totalBytes = 0;
    let content = '';

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        totalBytes += value.byteLength;

        if (totalBytes > MAX_RESPONSE_BYTES) {
          throw new ResponseSizeLimitError();
        }

        content += decoder.decode(value, { stream: true });
      }

      return content + decoder.decode();
    } catch (error: unknown) {
      void reader.cancel().catch(() => {});

      throw error;
    } finally {
      reader.releaseLock();
    }
  }
}
