/**
 * One store for the whole dashboard: status, plans, results, activity and
 * every action in the lifecycle. Actions mirror the engine's enforced
 * order (draft -> approved -> applied -> started -> results), so the UI
 * can only ever offer the next legal step.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import type {
  ActivityEntry,
  ExperimentResults,
  ExperimentSummary,
  Plan,
  PlanInput,
  StatusResponse,
  TrafficStats,
} from "./types";

export type View = "build" | "experiments" | "activity" | "integrations";

interface ResultsBundle {
  results: ExperimentResults | null;
  plan: Plan;
  traffic: TrafficStats;
}

interface Store {
  view: View;
  setView: (v: View) => void;

  status: StatusResponse | null;
  plans: Plan[];
  activePlan: Plan | null;
  results: ResultsBundle | null;
  experiments: ExperimentSummary[];
  activity: ActivityEntry[];

  /** Label of the in-flight action, drives progress UI. */
  busy: string | null;
  error: string | null;
  toast: string | null;

  selectPlan: (id: string | null) => void;
  refreshAll: () => Promise<void>;
  refreshActivity: () => Promise<void>;
  createPlan: (input: PlanInput) => Promise<Plan>;
  approveAndApply: (id: string, token: string) => Promise<Plan>;
  rejectPlan: (id: string, token: string) => Promise<void>;
  startExperiment: (id: string, token: string) => Promise<Plan>;
  sendTraffic: (id: string, token: string, count: number, rate?: number) => Promise<void>;
  loadResults: (id: string, opts?: { refresh?: boolean }) => Promise<void>;
  connect: (body: {
    mode: "demo" | "real";
    baseUrl?: string;
    apiToken?: string;
    environmentKey?: string;
  }) => Promise<void>;
  clearError: () => void;
  dismissToast: () => void;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [view, setView] = useState<View>("build");
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [results, setResults] = useState<ResultsBundle | null>(null);
  const [experiments, setExperiments] = useState<ExperimentSummary[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? null,
    [plans, activePlanId],
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T> => {
      setBusy(label);
      setError(null);
      try {
        return await fn();
      } catch (err) {
        setError((err as Error).message);
        throw err;
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const refreshAll = useCallback(async () => {
    try {
      const [s, p, e, a] = await Promise.all([api.status(), api.plans(), api.experiments(), api.activity()]);
      setStatus(s);
      setPlans(p.plans);
      setExperiments(e.experiments);
      setActivity(a.activity);
      setActivePlanId((prev) => prev ?? p.plans[0]?.id ?? null);
      // The API answered, so a "cannot reach" / proxy-500 banner is stale -
      // clear it, otherwise a recovered server still looks broken.
      setError((prev) => (prev && /cannot reach the testpilot api|request failed \(500\)/i.test(prev) ? null : prev));
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const refreshActivity = useCallback(async () => {
    try {
      const a = await api.activity();
      setActivity(a.activity);
    } catch {
      // poll failures are non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    const t = window.setInterval(() => void refreshActivity(), 5000);
    return () => window.clearInterval(t);
  }, [refreshAll, refreshActivity]);

  const patchPlan = useCallback((plan: Plan) => {
    setPlans((prev) => {
      const next = prev.map((p) => (p.id === plan.id ? plan : p));
      if (!next.some((p) => p.id === plan.id)) next.unshift(plan);
      return next;
    });
    setActivePlanId((prev) => prev ?? plan.id);
  }, []);

  const selectPlan = useCallback(
    (id: string | null) => {
      setActivePlanId(id);
      setResults(null);
    },
    [],
  );

  const clearError = useCallback(() => setError(null), []);
  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = null;
    setToast(null);
  }, []);

  const store: Store = {
    view,
    setView,
    status,
    plans,
    activePlan,
    results,
    experiments,
    activity,
    busy,
    error,
    toast,

    selectPlan,
    refreshAll,
    refreshActivity,

    createPlan: (input) =>
      run("Building the plan", async () => {
        const { plan } = await api.createPlan(input);
        patchPlan(plan);
        setActivePlanId(plan.id);
        setResults(null);
        showToast("Plan ready - review every step, then approve.");
        void refreshActivity();
        return plan;
      }),

    approveAndApply: (id, token) =>
      run("Creating flag, metric & experiment", async () => {
        const { plan } = await api.apply(id, token);
        patchPlan(plan);
        showToast("Applied to Flagsmith - the experiment is drafted, not running yet.");
        void refreshActivity();
        void refreshAll();
        return plan;
      }),

    rejectPlan: async (id, token) => {
      await run("Rejecting plan", async () => {
        const { plan } = await api.reject(id, token);
        patchPlan(plan);
        showToast("Plan rejected. Nothing was changed in Flagsmith.");
      });
    },

    startExperiment: (id, token) =>
      run("Starting the experiment", async () => {
        const { plan } = await api.start(id, token);
        patchPlan(plan);
        showToast("Experiment is live - exposures are being recorded.");
        void refreshActivity();
        void refreshAll();
        return plan;
      }),

    sendTraffic: async (id, token, count, rate) => {
      await run(`Sending ${count} simulated users`, async () => {
        await api.traffic(id, token, count, rate);
        showToast(`${count} identities sent. Results are computing...`);
        void refreshActivity();
        const bundle = await api.results(id);
        setResults(bundle);
        patchPlan(bundle.plan);
      });
    },

    loadResults: async (id, opts) => {
      await run(opts?.refresh ? "Refreshing results" : "Reading results", async () => {
        if (opts?.refresh) await api.refresh(id);
        const bundle = await api.results(id);
        setResults(bundle);
        patchPlan(bundle.plan);
      });
    },

    connect: async (body) => {
      await run("Connecting", async () => {
        await api.connect(body);
        await refreshAll();
        showToast(body.mode === "demo" ? "Simulator engaged." : "Connected to Flagsmith.");
      });
    },

    clearError,
    dismissToast,
  };

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
