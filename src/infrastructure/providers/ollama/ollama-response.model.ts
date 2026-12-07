import type { z } from 'zod';
import type { OllamaResponseSchema } from './schemas/ollama-response.schema.js';

export type OllamaResponse = z.infer<typeof OllamaResponseSchema>;
