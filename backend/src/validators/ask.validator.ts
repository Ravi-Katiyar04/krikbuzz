import { z } from 'zod';
import { sanitizeChatText } from './chat.validator.js';

export const askMatchBodySchema = z.object({
  question: z
    .string()
    .transform(sanitizeChatText)
    .pipe(
      z
        .string()
        .min(2, 'Question must be at least 2 characters')
        .max(300, 'Question cannot exceed 300 characters')
    ),
});

export type AskMatchBody = z.infer<typeof askMatchBodySchema>;
