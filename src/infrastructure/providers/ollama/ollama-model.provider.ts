import type { ModelProvider } from '../../../core/contracts/model-provider.interface.js';
import type { ModelRequest } from '../../../core/models/model-request.model.js';
import type { ModelResponse } from '../../../core/models/model-response.model.js';
import type { OllamaConfig } from './ollama-config.model.js';
import { OllamaHttpClient } from './ollama-http.client.js';
import { buildOllamaRequest, mapOllamaResponse } from './ollama.mapper.js';
import {
  validateOllamaConfig,
  validateModelRequest,
  validateOllamaResponse,
  validateOllamaCompletion,
} from './ollama.validator.js';

export class OllamaModelProvider implements ModelProvider {
  private readonly config: OllamaConfig;
  private readonly httpClient: OllamaHttpClient;

  constructor(config: OllamaConfig) {
    this.config = validateOllamaConfig(config);

    this.httpClient = new OllamaHttpClient({
      baseUrl: this.config.baseUrl,
      timeoutMs: this.config.timeoutMs,
    });
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const validatedRequest = validateModelRequest(request);

    const body = buildOllamaRequest(validatedRequest, this.config.model);

    const startedAt = performance.now();

    const data = await this.httpClient.executeRequest(body);

    const response = validateOllamaResponse(data);

    validateOllamaCompletion(response);

    return mapOllamaResponse(response, performance.now() - startedAt);
  }
}
