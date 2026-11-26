/**
 * Typed fetch client for the TestPilot API.
 * Every mutating call carries the plan's approval token - the server
 * (and the engine behind it) rejects anything without it.
 */
import type {
  ActivityEntry,
  ExperimentResults,
  ExperimentSummary,
  Plan,
  PlanInput,
  Snippet,
  StatusResponse,
  TrafficStats,
} from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      headers: { "Content-Type": "application/json" },
      ...init,
    });
  } catch {
    throw new Error("Cannot reach the TestPilot API. Is `npm run dev` running?");
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

export const api = {
  status: () => request<StatusResponse>("/api/status"),

  connect: (body: {
    mode: "demo" | "real";
    baseUrl?: string;
    apiToken?: string;
    environmentKey?: string;
  }) => post<{ ok: boolean; info: StatusResponse["info"]; config: StatusResponse["config"] }>("/api/connect", body),

  createPlan: (input: PlanInput) => post<{ plan: Plan }>("/api/plan", { input }),

  plans: () => request<{ plans: Plan[] }>("/api/plans"),
  plan: (id: string) => request<{ plan: Plan }>(`/api/plans/${id}`),

  approve: (id: string, token: string) => post<{ plan: Plan }>(`/api/plans/${id}/approve`, { token }),
  reject: (id: string, token: string) => post<{ plan: Plan }>(`/api/plans/${id}/reject`, { token }),
  apply: (id: string, token: string) => post<{ plan: Plan }>(`/api/plans/${id}/apply`, { token }),
  start: (id: string, token: string) => post<{ plan: Plan }>(`/api/plans/${id}/start`, { token }),

  traffic: (id: string, token: string, count: number, conversionRate?: number) =>
    post<{ sent: TrafficStats; traffic: TrafficStats }>(`/api/plans/${id}/traffic`, {
      token,
      count,
      conversionRate,
    }),

  results: (id: string) =>
    request<{ results: ExperimentResults | null; plan: Plan; traffic: TrafficStats }>(`/api/plans/${id}/results`),

  refresh: (id: string) => post<{ ok: boolean }>(`/api/plans/${id}/refresh`),

  snippets: (planId: string, language?: string) =>
    post<{ snippets: Snippet[] }>("/api/snippets", { planId, language }),

  experiments: () => request<{ experiments: ExperimentSummary[] }>("/api/experiments"),
  activity: () => request<{ activity: ActivityEntry[] }>("/api/activity"),
};
