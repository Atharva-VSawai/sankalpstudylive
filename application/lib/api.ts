import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

// A physical Android device resolves localhost to itself, not to the computer
// running Next.js. Keep local development configurable, but make release APKs
// usable when no Expo env file was included in the build.
const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
export const API_URL = (
  configuredApiUrl || "https://www.sankalpstudylive.in"
).replace(/\/$/, "");
const TOKEN_KEY = "sankalp_token";
let memoryToken: string | null | undefined;

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export const authStorage = {
  async getItem(key: string) {
    const saved = await SecureStore.getItemAsync(key);
    if (saved !== null) return saved;
    const legacy = await AsyncStorage.getItem(key);
    if (legacy !== null) await this.setItem(key, legacy);
    return legacy;
  },
  async setItem(key: string, value: string) {
    await SecureStore.setItemAsync(key, value);
    await AsyncStorage.removeItem(key);
  },
  async removeItem(key: string) {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  },
};

let getSessionToken: (() => Promise<string | null>) | undefined;
export function setSessionTokenProvider(provider?: () => Promise<string | null>) {
  getSessionToken = provider;
}

export const tokenStore = {
  get: async () => {
    if (getSessionToken) return getSessionToken();
    if (memoryToken !== undefined) return memoryToken;
    memoryToken = await authStorage.getItem(TOKEN_KEY);
    return memoryToken;
  },
  set: async (token: string | null) => {
    memoryToken = token;
    return token
      ? authStorage.setItem(TOKEN_KEY, token)
      : authStorage.removeItem(TOKEN_KEY);
  },
};

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    query?: Record<string, unknown>;
    timeoutMs?: number;
  } = {},
) {
  const query = new URLSearchParams();
  Object.entries(options.query ?? {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "")
      query.set(key, String(value));
  });
  const url = `${API_URL}/api${path}${query.toString() ? `?${query}` : ""}`;
  const token = await tokenStore.get();
  let response: Response;
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 12000,
  );
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (error: any) {
    throw new ApiError(
      error?.name === "AbortError" ? "NETWORK_TIMEOUT" : "NETWORK_ERROR",
      error?.name === "AbortError"
        ? `Sankalp took too long to respond. Check the phone's internet connection and try again.`
        : `Could not reach Sankalp at ${API_URL}. Check the phone's internet connection or set EXPO_PUBLIC_API_URL to the computer's LAN address before building. (${error?.message ?? "request failed"})`,
      0,
    );
  } finally {
    clearTimeout(timeout);
  }
  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(
      "INVALID_RESPONSE",
      `Sankalp returned an invalid response from ${API_URL}.`,
      response.status,
    );
  }
  if (!response.ok)
    throw new ApiError(
      data?.error?.code ?? "ERROR",
      data?.error?.message ?? response.statusText,
      response.status,
    );
  return data as T;
}

export const api = {
  get: <T>(path: string, query?: Record<string, unknown>) =>
    request<T>(path, { query }),
  post: <T>(path: string, body?: unknown, config?: { timeoutMs?: number }) =>
    request<T>(path, { method: "POST", body, timeoutMs: config?.timeoutMs }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PATCH", body }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body }),
  del: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "DELETE", body }),
};
