import type { ModelMessage } from './model-message.model.js';

export interface ModelRequest {
  messages: readonly ModelMessage[];
  temperature?: number;
  maxOutputTokens?: number;
}
