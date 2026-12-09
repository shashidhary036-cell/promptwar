/**
 * CENTRALIZED GOOGLE GEMINI SDK CLIENT (Backend-Only)
 *
 * Uses the official `@google/genai` SDK with `GEMINI_API_KEY` and `GEMINI_MODEL`
 * strictly from backend environment variables. Never logs or exposes API keys.
 */

import { GoogleGenAI } from '@google/genai';

export type GeminiErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'QUOTA_RATE_LIMIT'
  | 'NETWORK_ERROR'
  | 'API_ERROR';

export class GeminiClientError extends Error {
  code: GeminiErrorCode;
  httpStatus?: number;
  retryable: boolean;

  constructor(code: GeminiErrorCode, message: string, httpStatus?: number, retryable = false) {
    super(sanitizeErrorMessage(message));
    this.name = 'GeminiClientError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.retryable = retryable;
  }
}

/** Strips anything resembling a Google API key (`AIza...`) from error text before logging/returning. */
export function sanitizeErrorMessage(msg: string): string {
  return msg.replace(/AIza[0-9A-Za-z_-]{15,}/g, '[REDACTED_API_KEY]');
}

export function getGeminiConfig(): { apiKey: string | null; model: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || null;
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  return { apiKey, model };
}

export function classifyGeminiError(err: unknown): GeminiClientError {
  if (err instanceof GeminiClientError) return err;

  const rawMsg = err instanceof Error ? err.message : String(err);
  const status =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : undefined;

  const lower = rawMsg.toLowerCase();

  if (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted')
  ) {
    return new GeminiClientError(
      'QUOTA_RATE_LIMIT',
      'Gemini API quota or rate limit exceeded (HTTP 429). Falling back safely.',
      429,
      true
    );
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated')
  ) {
    return new GeminiClientError(
      'INVALID_API_KEY',
      'Gemini API key is invalid or unauthorized.',
      status ?? 401,
      false
    );
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('network')
  ) {
    return new GeminiClientError(
      'NETWORK_ERROR',
      'Network failure or timeout connecting to Gemini API.',
      undefined,
      true
    );
  }

  return new GeminiClientError(
    'API_ERROR',
    `Gemini API request failed: ${sanitizeErrorMessage(rawMsg).slice(0, 200)}`,
    status,
    Boolean(status && status >= 500)
  );
}

export interface GeminiCallOptions {
  apiKey?: string;
  model?: string;
  temperature?: number;
  responseMimeType?: string;
  timeoutMs?: number;
  /** Optional custom SDK invoker for deterministic unit/chaos testing */
  customInvoker?: () => Promise<{ text?: string }>;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Gemini request timeout after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isTransientDemandError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status = (err as { status?: unknown })?.status;
  return status === 503 || msg.includes('"code":503') || msg.includes('unavailable') || msg.includes('high demand');
}

async function callWithTransientRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isTransientDemandError(err)) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function generateGeminiText(
  prompt: string,
  options: GeminiCallOptions = {}
): Promise<{ text: string; model: string }> {
  const cfg = getGeminiConfig();
  const apiKey = options.apiKey !== undefined ? options.apiKey.trim() : cfg.apiKey;
  const model = options.model || cfg.model;

  if (!options.customInvoker && !apiKey) {
    throw new GeminiClientError('MISSING_API_KEY', 'GEMINI_API_KEY is not configured in backend environment.');
  }

  try {
    const timeoutMs = options.timeoutMs ?? 12000;
    const response = options.customInvoker
      ? await withTimeout(options.customInvoker(), timeoutMs)
      : await callWithTransientRetry(() =>
          withTimeout(
            new GoogleGenAI({ apiKey: apiKey! }).models.generateContent({
              model,
              contents: prompt,
              config: {
                temperature: options.temperature ?? 0,
                ...(options.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
              },
            }),
            timeoutMs
          )
        );

    const text = (response.text ?? '').trim();
    if (!text) {
      throw new GeminiClientError('API_ERROR', 'Gemini returned an empty response.', 502, true);
    }
    return { text, model };
  } catch (err) {
    throw classifyGeminiError(err);
  }
}

export async function generateGeminiMultimodal(
  prompt: string,
  imageBuffer: Buffer,
  mimeType: string,
  options: GeminiCallOptions = {}
): Promise<{ text: string; model: string }> {
  const cfg = getGeminiConfig();
  const apiKey = options.apiKey !== undefined ? options.apiKey.trim() : cfg.apiKey;
  const model = options.model || cfg.model;

  if (!options.customInvoker && !apiKey) {
    throw new GeminiClientError('MISSING_API_KEY', 'GEMINI_API_KEY is not configured in backend environment.');
  }

  try {
    const timeoutMs = options.timeoutMs ?? 15000;
    const base64Data = imageBuffer.toString('base64');
    const response = options.customInvoker
      ? await withTimeout(options.customInvoker(), timeoutMs)
      : await callWithTransientRetry(() =>
          withTimeout(
            new GoogleGenAI({ apiKey: apiKey! }).models.generateContent({
              model,
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: prompt },
                    { inlineData: { mimeType, data: base64Data } },
                  ],
                },
              ],
              config: {
                temperature: options.temperature ?? 0,
                ...(options.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
              },
            }),
            timeoutMs
          )
        );

    const text = (response.text ?? '').trim();
    if (!text) {
      throw new GeminiClientError('API_ERROR', 'Gemini multimodal call returned an empty response.', 502, true);
    }
    return { text, model };
  } catch (err) {
    throw classifyGeminiError(err);
  }
}
