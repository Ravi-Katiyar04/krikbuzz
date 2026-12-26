import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';

export interface GenerateTextOptions {
  systemInstruction?: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  model?: string;
  apiKey?: string;
  cacheKey?: string;
  cacheTtlMs?: number;
}

export interface AiGenerationResult {
  text: string;
  model: string;
  cached: boolean;
}

export interface AiClientAdapter {
  generateContent(params: {
    model: string;
    contents: string;
    systemInstruction?: string;
    temperature?: number;
    maxOutputTokens?: number;
  }): Promise<string | undefined>;
}

interface CacheEntry {
  value: AiGenerationResult;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 250;
const responseCache = new Map<string, CacheEntry>();

let cachedSdkKey = '';
let cachedSdkClient: GoogleGenAI | null = null;

const getSdkClient = (apiKey: string): GoogleGenAI => {
  if (cachedSdkClient && cachedSdkKey === apiKey) {
    return cachedSdkClient;
  }
  cachedSdkKey = apiKey;
  cachedSdkClient = new GoogleGenAI({ apiKey });
  return cachedSdkClient;
};

const createSdkAdapter = (apiKey: string): AiClientAdapter => ({
  async generateContent(params) {
    const client = getSdkClient(apiKey);
    const response = await client.models.generateContent({
      model: params.model,
      contents: params.contents,
      config: {
        ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
        ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
        ...(params.maxOutputTokens !== undefined
          ? { maxOutputTokens: params.maxOutputTokens }
          : {}),
      },
    });
    return response.text;
  },
});

const getCached = (key: string): AiGenerationResult | null => {
  const entry = responseCache.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() >= entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return { ...entry.value, cached: true };
};

const setCached = (key: string, value: AiGenerationResult, ttlMs: number): void => {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) {
      responseCache.delete(oldestKey);
    }
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
};

export const clearAiCache = (): void => {
  responseCache.clear();
};

const isRetryableError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const errObj = error as { status?: number; code?: number; name?: string; message?: string };
  const status = errObj.status ?? errObj.code;
  if (status === 429 || (typeof status === 'number' && status >= 500)) {
    return true;
  }
  const message = (errObj.message ?? '').toLowerCase();
  return (
    errObj.name === 'AiTimeoutError' ||
    message.includes('timeout') ||
    message.includes('rate limit') ||
    message.includes('resource_exhausted') ||
    message.includes('unavailable') ||
    message.includes('econnreset') ||
    message.includes('etimedout')
  );
};

const withTimeout = async <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Gemini request timed out after ${timeoutMs}ms`);
      err.name = 'AiTimeoutError';
      reject(err);
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref();
  });

const sanitizeErrorReason = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return 'unknown AI service error';
  }
  if (error.name === 'AiTimeoutError') {
    return error.message;
  }
  const status = (error as { status?: number }).status;
  if (typeof status === 'number') {
    return `Gemini API HTTP ${status}`;
  }
  return 'Gemini API request failed';
};

export const generateAiText = async (
  prompt: string,
  options: GenerateTextOptions & { adapter?: AiClientAdapter } = {}
): Promise<AiGenerationResult> => {
  if (options.cacheKey) {
    const cached = getCached(options.cacheKey);
    if (cached) {
      return cached;
    }
  }

  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY ?? env.geminiApiKey;
  if (!options.adapter && (!apiKey || apiKey.trim().length === 0)) {
    const err = new Error('GEMINI_API_KEY is not configured');
    err.name = 'AiNotConfiguredError';
    throw err;
  }

  const model = options.model ?? process.env.GEMINI_MODEL ?? env.geminiModel;
  const timeoutMs = options.timeoutMs ?? env.geminiAiTimeoutMs;
  const maxRetries = options.maxRetries ?? env.geminiAiMaxRetries;
  const adapter = options.adapter ?? createSdkAdapter(apiKey);

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const rawText = await withTimeout(
        adapter.generateContent({
          model,
          contents: prompt,
          systemInstruction: options.systemInstruction,
          temperature: options.temperature ?? 0.2,
          maxOutputTokens: options.maxOutputTokens ?? 256,
        }),
        timeoutMs
      );

      const text = (rawText ?? '').trim();
      if (!text) {
        throw new Error('Gemini returned an empty response');
      }

      const result: AiGenerationResult = { text, model, cached: false };
      if (options.cacheKey) {
        setCached(options.cacheKey, result, options.cacheTtlMs ?? env.geminiQaCacheTtlMs);
      }
      return result;
    } catch (error) {
      lastError = error;
      const canRetry = attempt < maxRetries && isRetryableError(error);
      console.warn(
        `[ai] Attempt ${attempt + 1}/${maxRetries + 1} failed (${sanitizeErrorReason(error)})${canRetry ? '; retrying' : ''}`
      );
      if (!canRetry) {
        break;
      }
      await sleep(150 * 2 ** attempt);
    }
  }

  throw new Error(sanitizeErrorReason(lastError));
};
