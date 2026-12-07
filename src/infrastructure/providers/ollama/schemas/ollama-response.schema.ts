import { z } from 'zod';

export const OllamaResponseSchema = z
  .object({
    model: z.string().min(1),

    message: z.object({
      role: z.string(),
      content: z.string(),
      thinking: z.string().optional(),
    }),

    done: z.boolean(),
    done_reason: z.string().optional(),

    total_duration: z.number().int().nonnegative().optional(),
    prompt_eval_count: z.number().int().nonnegative().optional(),
    eval_count: z.number().int().nonnegative().optional(),
  })
  .refine(
    (response) => {
      const inputTokens = response.prompt_eval_count;
      const outputTokens = response.eval_count;

      if (inputTokens === undefined || outputTokens === undefined) {
        return true;
      }

      return Number.isSafeInteger(inputTokens + outputTokens);
    },
    {
      message: 'Total token count exceeds the safe integer range.',
    },
  );
