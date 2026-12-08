import { z } from 'zod';
import { OllamaHttpConfigSchema } from './ollama-http-config.schema.js';

export const OllamaConfigSchema = OllamaHttpConfigSchema.extend({
  model: z.string().trim().min(1),
});
