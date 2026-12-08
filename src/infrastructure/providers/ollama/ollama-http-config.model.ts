import type { z } from 'zod';
import type { OllamaHttpConfigSchema } from './schemas/ollama-http-config.schema.js';

export type OllamaHttpConfig = z.infer<typeof OllamaHttpConfigSchema>;
