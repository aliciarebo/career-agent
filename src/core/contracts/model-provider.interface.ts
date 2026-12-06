import type { ModelRequest } from '../models/model-request.model.js';
import type { ModelResponse } from '../models/model-response.model.js';

export interface ModelProvider {
  generate(request: ModelRequest): Promise<ModelResponse>;
}
