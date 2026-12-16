import { auth } from './firebase';

let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null): void {
  memorySessionToken = token;
}

export function clearMemorySessionToken(): void {
  memorySessionToken = null;
}

async function buildAuthHeaders(extra?: HeadersInit, hasJsonBody = false): Promise<Headers> {
  const headers = new Headers(extra);
  headers.set('X-Requested-With', 'TaskFlow');

  if (hasJsonBody && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('Authorization')) {
    if (memorySessionToken) {
      headers.set('Authorization', `Bearer ${memorySessionToken}`);
    } else if (auth.currentUser) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${idToken}`);
      } catch {
        // Fallback to HttpOnly session cookie if present
      }
    }
  }
  return headers;
}

const TRANSIENT_RETRY_DELAYS_MS = [350, 900];

function isTransientNetworkError(err: unknown): boolean {
  return err instanceof TypeError;
}

async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= TRANSIENT_RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await fetch(url, init);
    } catch (err) {
      if (init.signal?.aborted) {
        throw err;
      }
      lastError = err;
      if (!isTransientNetworkError(err) || attempt === TRANSIENT_RETRY_DELAYS_MS.length) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, TRANSIENT_RETRY_DELAYS_MS[attempt]));
    }
  }
  if (lastError instanceof TypeError) {
    throw new Error('Unable to reach the TaskFlow server. Please try again in a moment.');
  }
  throw lastError;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const hasJsonBody = Boolean(options.body && typeof options.body === 'string');
  const headers = await buildAuthHeaders(options.headers, hasJsonBody);

  const response = await fetchWithRetry(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${response.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export interface StreamHandlers {
  onMeta?: (payload: { conversationId: number; userMessageId: number }) => void;
  onDelta?: (text: string) => void;
  onDone?: (payload: { conversationId: number; message: unknown }) => void;
  onError?: (errorMessage: string) => void;
}

export async function apiStreamPost(
  url: string,
  body: Record<string, unknown>,
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const headers = await buildAuthHeaders(undefined, true);
  headers.set('Accept', 'text/event-stream');

  const response = await fetchWithRetry(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    credentials: 'include',
    signal,
  });

  if (!response.ok) {
    let errMsg = `Request failed (${response.status})`;
    try {
      const parsed = (await response.json()) as { error?: string };
      if (parsed?.error) errMsg = parsed.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(errMsg);
  }

  if (!response.body) {
    throw new Error('Streaming response body unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchFrame = (rawFrame: string) => {
    const lines = rawFrame.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    try {
      const parsed = JSON.parse(rawData);
      if (eventName === 'meta') {
        handlers.onMeta?.(parsed);
      } else if (eventName === 'delta' && typeof parsed?.text === 'string') {
        handlers.onDelta?.(parsed.text);
      } else if (eventName === 'done') {
        handlers.onDone?.(parsed);
      } else if (eventName === 'error') {
        handlers.onError?.(parsed?.error || 'AI stream error');
      }
    } catch {
      // Ignore malformed SSE frame
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let splitIdx = buffer.indexOf('\n\n');
    while (splitIdx !== -1) {
      const frame = buffer.slice(0, splitIdx);
      buffer = buffer.slice(splitIdx + 2);
      if (frame.trim()) {
        dispatchFrame(frame);
      }
      splitIdx = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    dispatchFrame(buffer);
  }
}

