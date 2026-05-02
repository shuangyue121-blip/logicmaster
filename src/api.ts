import type { BootstrapResponse, SessionDetail } from "./types";

let accessToken = "";

export function setAccessToken(token: string) {
  accessToken = token;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const response = await fetch(url, {
    headers,
    ...init,
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error ?? "Request failed");
  }

  return (await response.json()) as T;
}

export function getBootstrap() {
  return request<BootstrapResponse>("/api/bootstrap");
}

export function createSession(initialRequirement: string) {
  return request<{ session: SessionDetail; growth: BootstrapResponse["growth"] }>("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ initialRequirement }),
  });
}

export function getSession(sessionId: number) {
  return request<{ session: SessionDetail; growth: BootstrapResponse["growth"] }>(`/api/sessions/${sessionId}`);
}

export function sendMessage(sessionId: number, content: string, forceSupport = false) {
  return request<{ session: SessionDetail; growth: BootstrapResponse["growth"] }>(
    `/api/sessions/${sessionId}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ content, forceSupport }),
    },
  );
}
