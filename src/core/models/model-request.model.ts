import type { z } from 'zod';
import type { ModelRequestSchema } from '../schemas/model-request.schema.js';

export type ModelRequest = z.infer<typeof ModelRequestSchema>;
