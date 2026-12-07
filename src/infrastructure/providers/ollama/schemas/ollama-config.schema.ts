import { z } from 'zod';

export const OllamaConfigSchema = z.object({
  baseUrl: z
    .url({
      protocol: /^https?$/,
    })
    .refine((value) => !value.includes('?') && !value.includes('#'), {
      message: 'Base URL must not contain a query or fragment.',
    }),
  model: z.string().trim().min(1),
  timeoutMs: z.number().int().positive().max(2_147_483_647),
});
