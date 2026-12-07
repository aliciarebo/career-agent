import type { ModelProvider } from '../../../core/contracts/model-provider.interface.js';

import type { ModelRequest } from '../../../core/models/model-request.model.js';

import type { ModelResponse } from '../../../core/models/model-response.model.js';
import { isAllowedOllamaDestination } from './security/ollama-destination.policy.js';
import type { ModelUsage } from '../../../core/models/model-usage.model.js';
import { OllamaResponseSchema } from './schemas/ollama-response.schema.js';
import type { OllamaConfig } from './ollama-config.model.js';
import type { OllamaRequest } from './ollama-request.model.js';
import type { OllamaResponse } from './ollama-response.model.js';
import { ModelProviderError } from '../../../core/errors/model-provider.error.js';
import { OllamaConfigSchema } from './schemas/ollama-config.schema.js';
import { ModelRequestSchema } from '../../../core/schemas/model-request.schema.js';

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
class ResponseSizeLimitError extends Error {
  constructor() {
    super('Response size limit exceeded.');
    this.name = 'ResponseSizeLimitError';
  }
}
export class OllamaModelProvider implements ModelProvider {
  private readonly config: OllamaConfig;

  constructor(config: OllamaConfig) {
    const result = OllamaConfigSchema.safeParse(config);

    if (!result.success) {
      throw new ModelProviderError(
        'INVALID_CONFIG',
        'Invalid Ollama provider configuration.',
      );
    }

    if (!isAllowedOllamaDestination(result.data.baseUrl)) {
      throw new ModelProviderError(
        'DESTINATION_NOT_ALLOWED',
        'Ollama provider destination is not allowed.',
      );
    }

    this.config = result.data;
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const validatedRequest = this.validateRequest(request);
    const body = this.buildRequest(validatedRequest);

    const startedAt = performance.now();

    const data = await this.executeRequest(body);

    this.validateCompletion(data);

    return this.mapResponse(data, performance.now() - startedAt);
  }

  private buildRequest(request: ModelRequest): OllamaRequest {
    return {
      model: this.config.model,
      messages: request.messages,
      stream: false,
      think: false,
      options: {
        ...(request.temperature !== undefined
          ? { temperature: request.temperature }
          : {}),
        ...(request.maxOutputTokens !== undefined
          ? { num_predict: request.maxOutputTokens }
          : {}),
      },
    };
  }

  private mapResponse(
    response: OllamaResponse,
    elapsedMs: number,
  ): ModelResponse {
    return {
      content: response.message.content,
      model: response.model,
      provider: 'ollama',
      durationMs: elapsedMs,
      usage: this.mapUsage(response),
    };
  }

  private mapUsage(response: OllamaResponse): ModelUsage | null {
    if (
      response.prompt_eval_count === undefined ||
      response.eval_count === undefined
    ) {
      return null;
    }

    return {
      inputTokens: response.prompt_eval_count,
      outputTokens: response.eval_count,
      totalTokens: response.prompt_eval_count + response.eval_count,
    };
  }

  private validateCompletion(response: OllamaResponse): void {
    if (!response.done) {
      throw new ModelProviderError(
        'INCOMPLETE_GENERATION',
        'Ollama generation did not complete.',
      );
    }

    if (response.done_reason === 'length') {
      throw new ModelProviderError(
        'OUTPUT_TRUNCATED',
        'Ollama generation exceeded the output token limit.',
      );
    }

    if (response.message.content.trim().length === 0) {
      throw new ModelProviderError(
        'INVALID_RESPONSE',
        'Ollama returned empty response content.',
      );
    }
  }

  private async executeRequest(body: OllamaRequest): Promise<OllamaResponse> {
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

    const data = await this.parseResponse(response, signal);

    return this.validateResponse(data);
  }

  private validateRequest(request: ModelRequest): ModelRequest {
    const result = ModelRequestSchema.safeParse(request);

    if (!result.success) {
      throw new ModelProviderError(
        'INVALID_REQUEST',
        'Invalid model generation request.',
      );
    }

    return result.data;
  }

  private validateResponse(data: unknown): OllamaResponse {
    const result = OllamaResponseSchema.safeParse(data);

    if (!result.success) {
      throw new ModelProviderError(
        'INVALID_RESPONSE',
        'Invalid Ollama response structure.',
      );
    }

    return result.data;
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
