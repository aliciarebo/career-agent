import type { z } from 'zod';
import type { OllamaConfigSchema } from './schemas/ollama-config.schema.js';

export type OllamaConfig = z.infer<typeof OllamaConfigSchema>;
