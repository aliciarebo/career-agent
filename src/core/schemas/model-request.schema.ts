import { z } from 'zod';
import { ModelMessageSchema } from './model-message.schema.js';

export const ModelRequestSchema = z.object({
  messages: z.array(ModelMessageSchema).min(1).readonly(),
  temperature: z.number().min(0).max(2).optional(),
  maxOutputTokens: z.number().int().positive().optional(),
});
