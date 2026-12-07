import { z } from 'zod';

export const OllamaConfigSchema = z.object({
  baseUrl: z
    .url({
      protocol: /^https?$/,
    })
    .refine((value) => !value.includes('?') && !value.includes('#'), {
      message: 'Base URL must not contain a query or fragment.',
    })
    .refine(
      (value) => {
        if (!URL.canParse(value)) {
          return false;
        }

        const url = new URL(value);

        return url.username === '' && url.password === '';
      },
      {
        message: 'Base URL must not contain credentials.',
      },
    )
    .refine(
      (value) => {
        if (!URL.canParse(value)) {
          return false;
        }

        return new URL(value).pathname === '/';
      },
      {
        message: 'Base URL must not contain a path.',
      },
    ),
  model: z.string().trim().min(1),
  timeoutMs: z.number().int().positive().max(2_147_483_647),
});
