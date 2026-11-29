import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ShieldCheck, Server, Gamepad2, X, AlertTriangle } from "lucide-react";
import { useStore } from "../store";
import { Button, Chip, Field, Kicker, StatusDot, cx, inputCls } from "./ui";

export function ConnectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { status, connect, busy, error, clearError } = useStore();
  const [mode, setMode] = useState<"demo" | "real">("demo");
  const [baseUrl, setBaseUrl] = useState("http://localhost:8000");
  const [apiToken, setApiToken] = useState("");
  const [environmentKey, setEnvironmentKey] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open && status) {
      setMode(status.mode);
      setBaseUrl(status.config.baseUrl ?? "http://localhost:8000");
      setLocalError(null);
      clearError();
    }
  }, [open, status, clearError]);

  const submit = async () => {
    setLocalError(null);
    clearError();
    if (mode === "real" && (!baseUrl || !apiToken || !environmentKey)) {
      setLocalError("URL, API token and environment key are all required.");
      return;
    }
    try {
      await connect(
        mode === "real"
          ? { mode: "real", baseUrl, apiToken, environmentKey }
          : { mode: "demo" },
      );
      onClose();
    } catch {
      // store holds the error; surfaced inside the modal below
    }
  };

  // Failures must be visible where the user is looking - the page-level
  // banner sits behind this overlay.
  const shownError = localError ?? error;

  const info = status?.info;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-strong w-full max-w-lg rounded-2xl p-6"
          >
            <div className="mb-5 flex items-start justify-between">
              <div>
                <Kicker>Connection</Kicker>
                <h2 className="mt-1 text-xl font-semibold">Where should TestPilot fly?</h2>
              </div>
              <button onClick={onClose} className="rounded-lg p-1.5 text-mist hover:bg-white/10 hover:text-white">
                <X size={17} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <ModeCard
                active={mode === "demo"}
                onClick={() => setMode("demo")}
                icon={<Gamepad2 size={17} />}
                title="Simulator"
                desc="Full lifecycle, zero setup. Perfect for seeing the flow."
              />
              <ModeCard
                active={mode === "real"}
                onClick={() => setMode("real")}
                icon={<Server size={17} />}
                title="Flagsmith"
                desc="Your instance: Cloud or self-hosted with Docker."
              />
            </div>

            <AnimatePresence mode="wait">
              {mode === "real" && (
                <motion.div
                  key="real"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="mt-4 space-y-3.5">
                    <Field label="Management API URL" hint="Cloud: https://api.flagsmith.com">
                      <input
                        className={inputCls}
                        value={baseUrl}
                        onChange={(e) => setBaseUrl(e.target.value)}
                        placeholder="http://localhost:8000"
                      />
                    </Field>
                    <Field label="Organisation API token" hint="From Organisation → Settings → API tokens">
                      <input
                        className={cx(inputCls, "font-mono")}
                        type="password"
                        value={apiToken}
                        onChange={(e) => setApiToken(e.target.value)}
                        placeholder="ser.abc..."
                      />
                    </Field>
                    <Field label="Environment key" hint="The public key your SDK uses">
                      <input
                        className={cx(inputCls, "font-mono")}
                        value={environmentKey}
                        onChange={(e) => setEnvironmentKey(e.target.value)}
                        placeholder="d34f...9ab"
                      />
                    </Field>

                    <div className="flex items-start gap-2 rounded-xl border border-amber/25 bg-amber/[0.07] px-3.5 py-3 text-[12px] leading-relaxed text-amber/90">
                      <ShieldCheck size={15} className="mt-0.5 shrink-0" />
                      <span>
                        The token stays inside the API process (saved to <code className="font-mono">.testpilot/</code>,
                        gitignored). It is never sent to this browser and never logged.
                      </span>
                    </div>

                    {info?.mode === "real" && info.warehouseConnected === false && (
                      <div className="flex items-start gap-2 rounded-xl border border-coral/30 bg-coral/[0.08] px-3.5 py-3 text-[12px] text-coral">
                        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                        <span>
                          No warehouse connected on this environment - experiment events will be rejected. Connect one in
                          Flagsmith (Settings → Warehouse) before sending traffic.
                        </span>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {shownError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-coral/35 bg-coral/[0.08] px-3.5 py-3 text-[12px] leading-relaxed text-coral">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span className="min-w-0 flex-1 break-words">{shownError}</span>
              </div>
            )}

            <div className="mt-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[11.5px] text-mist">
                <StatusDot tone={mode === "demo" ? "amber" : "signal"} pulse />
                {mode === "demo" ? "Simulated Flagsmith, honest stats" : `Connected: ${info?.projectName ?? "—"}`}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={submit} loading={busy === "Connecting"}>
                  Connect
                </Button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ModeCard({
  active,
  onClick,
  icon,
  title,
  desc,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cx(
        "rounded-xl border p-4 text-left transition-all",
        active
          ? "border-signal/55 bg-signal/[0.08] shadow-[0_0_24px_rgba(53,240,138,0.14)]"
          : "border-white/10 bg-white/[0.03] hover:border-white/25",
      )}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className={active ? "text-signal" : "text-mist"}>{icon}</span>
        <Chip tone={active ? "signal" : "mist"}>{active ? "selected" : "select"}</Chip>
      </div>
      <div className="text-sm font-semibold">{title}</div>
      <div className="mt-1 text-[11.5px] leading-relaxed text-mist">{desc}</div>
    </button>
  );
}
