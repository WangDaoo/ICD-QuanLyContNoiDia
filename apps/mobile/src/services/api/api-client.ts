import { authStorage } from '../../storage/auth.storage';
import { getApiPayload, getApiErrorMessage, isGatePassTokenError } from './api-protocol';
import type { AuthUser } from '../../features/auth/auth.types';
import { connectionGate } from './connection-gate';

const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

if (!apiBaseUrl) {
  throw new Error('EXPO_PUBLIC_API_BASE_URL is not configured.');
}

const API_BASE_URL = apiBaseUrl.replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(getApiErrorMessage(body, status));
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  retryUnauthorized?: boolean;
  timeoutMs?: number;
  idempotencyKey?: string;
};

type RefreshResponse = {
  accessToken: string;
  refreshToken: string;
  user?: AuthUser;
};

let refreshPromise: Promise<string | null> | null = null;
let sessionGeneration = 0;

export function currentApiSession(): number { return sessionGeneration; }

export function invalidateApiSession(): void {
  sessionGeneration++;
  refreshPromise = null;
}

let unauthorizedHandler: (() => void) | null = null;
let refreshedUserHandler: ((user: AuthUser) => void) | null = null;

export function setRefreshedUserHandler(handler: ((user: AuthUser) => void) | null): void {
  refreshedUserHandler = handler;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function parseResponse(response: Response): Promise<unknown> {
  const text = await response.text();

  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function fetchApiResponse(url: string, options: RequestInit, timeoutMs = 15_000, businessWrite = false) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('timeout'));
    }, timeoutMs);
  });
  try {
    const received = await Promise.race([deadline, (async () => {
      const response = await fetch(url, { ...options, signal: controller.signal });
      return { response, responseBody: await parseResponse(response) };
    })()]);
    connectionGate.reportRequest(true);
    return received;
  } catch {
    connectionGate.reportRequest(false);
    if (businessWrite) throw new TypeError('Chưa xác định kết quả. Kiểm tra hồ sơ trên máy chủ trước khi gửi lại.');
    if (controller.signal.aborted) throw new TypeError('Máy chủ chưa trả lời trong thời hạn chờ. Kiểm tra mạng và thử lại.');
    throw new TypeError('Không kết nối được máy chủ. Kiểm tra mạng và thử lại.');
  } finally {
    clearTimeout(timer);
  }
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const generation = sessionGeneration;
  const refreshing = (async () => {
    const refreshToken = await authStorage.getRefreshToken();
    if (generation !== sessionGeneration) return null;

    if (!refreshToken) {
      await authStorage.clear();
      unauthorizedHandler?.();
      return null;
    }

    const { response, responseBody } = await fetchApiResponse(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        refreshToken,
      }),
    });
    if (generation !== sessionGeneration) return null;

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        await authStorage.clear();
        unauthorizedHandler?.();
        return null;
      }
      throw new ApiError(response.status, responseBody);
    }

    const result = getApiPayload(responseBody) as RefreshResponse;
    if (generation !== sessionGeneration) return null;

    await authStorage.setTokens(result.accessToken, result.refreshToken);
    if (generation !== sessionGeneration) return null;
    if (result.user) refreshedUserHandler?.(result.user);

    return result.accessToken;
  })().finally(() => {
    if (refreshPromise === refreshing) refreshPromise = null;
  });

  refreshPromise = refreshing;
  return refreshing;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const generation = sessionGeneration;
  const { method = 'GET', body, auth = true, retryUnauthorized = true } = options;
  if (method !== 'GET' && auth && !path.startsWith('/auth/')) connectionGate.assertWriteAllowed();

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !multipart) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const accessToken = await authStorage.getAccessToken();

    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
  }
  if (auth && generation !== sessionGeneration) throw new Error('Phiên đăng nhập đã kết thúc.');

  const { response, responseBody } = await fetchApiResponse(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: multipart ? body : body === undefined ? undefined : JSON.stringify(body),
  }, options.timeoutMs, method !== 'GET' && auth && !path.startsWith('/auth/'));

  if (auth && generation !== sessionGeneration) throw new Error('Phiên đăng nhập đã kết thúc.');
  // A signed Gate Pass is a business credential, separate from the user's session.
  const invalidGatePass = isGatePassTokenError(responseBody);
  if (response.status === 401 && auth && retryUnauthorized && !invalidGatePass) {
    const newAccessToken = await refreshAccessToken();

    if (newAccessToken) {
      return apiRequest<T>(path, {
        ...options,
        retryUnauthorized: false,
      });
    }
  }

  if (!response.ok) {
    if (response.status === 401 && auth && !retryUnauthorized && !invalidGatePass) {
      await authStorage.clear();
      unauthorizedHandler?.();
    }
    throw new ApiError(response.status, responseBody);
  }

  return getApiPayload(responseBody) as T;
}

export const apiClient = {
  get<T>(path: string) {
    return apiRequest<T>(path);
  },

  post<T>(path: string, body?: unknown, idempotencyKey?: string) {
    return apiRequest<T>(path, {
      method: 'POST',
      idempotencyKey,
      body,
    });
  },

  put<T>(path: string, body?: unknown) {
    return apiRequest<T>(path, {
      method: 'PUT',
      body,
    });
  },

  patch<T>(path: string, body?: unknown) {
    return apiRequest<T>(path, {
      method: 'PATCH',
      body,
    });
  },

  delete<T>(path: string, body?: unknown) {
    return apiRequest<T>(path, {
      method: 'DELETE',
      body,
    });
  },
};
