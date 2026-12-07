import { z } from 'zod';

export const ModelMessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant']),
  content: z.string().refine((content) => content.trim().length > 0, {
    message: 'Message content must not be empty.',
  }),
});
