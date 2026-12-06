import type { ModelUsage } from './model-usage.model.js';

export interface ModelResponse {
  content: string;
  model: string;
  provider: string;
  durationMs: number;
  usage: ModelUsage | null;
}
