import type { ModelMessage } from '../../../core/models/model-message.model.js';

export interface OllamaRequest {
  model: string;
  messages: readonly ModelMessage[];
  stream: boolean;
  think: boolean;
  options: {
    temperature?: number;
    num_predict?: number;
  };
}
