import { z } from 'zod';

// Strip null bytes, control chars (except newline/tab), and zero-width bypass chars
export const sanitizeChatText = (raw: string): string => {
  let cleaned = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    const isDisallowedControl =
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f;
    const isZeroWidth =
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2060 && code <= 0x206f) ||
      code === 0xfeff;
    if (!isDisallowedControl && !isZeroWidth) {
      cleaned += raw[i];
    }
  }
  return cleaned
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export const sendChatBodySchema = z.object({
  text: z
    .string()
    .transform(sanitizeChatText)
    .pipe(
      z
        .string()
        .min(1, 'Message text cannot be empty')
        .max(500, 'Message text cannot exceed 500 characters')
    ),
});

export const listChatQuerySchema = z.object({
  limit: z.preprocess((val) => {
    if (val === undefined) return undefined;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '' || !/^\d+$/.test(trimmed)) return NaN;
      return Number(trimmed);
    }
    return val;
  }, z.number().int('limit must be an integer').min(1).max(100).default(50)),
  since: z
    .string()
    .trim()
    .datetime({ offset: true, message: 'since must be a valid ISO timestamp' })
    .optional(),
});

export type SendChatBody = z.infer<typeof sendChatBodySchema>;
export type ListChatQuery = z.infer<typeof listChatQuerySchema>;
