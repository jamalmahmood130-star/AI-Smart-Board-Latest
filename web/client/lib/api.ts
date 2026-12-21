export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Smart-Board", "1");
  if (typeof init.body === "string") headers.set("Content-Type", "application/json");
  const response = await fetch("/api" + path, { ...init, headers, cache: "no-store" });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, typeof body?.detail === "string" ? body.detail : "The classroom is unavailable. Try again.");
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export type Profile = { id: number; name: string; email: string };
