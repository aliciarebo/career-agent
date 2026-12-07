import type { z } from 'zod';
import type { ModelMessageSchema } from '../schemas/model-message.schema.js';

export type ModelMessage = z.infer<typeof ModelMessageSchema>;

export type ModelRole = ModelMessage['role'];
