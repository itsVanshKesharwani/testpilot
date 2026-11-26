import React, { useState } from "react";
import { motion } from "framer-motion";
import { Plug, Github, BookOpen, Zap } from "lucide-react";
import { useStore, type View } from "../store";
import { Chip, StatusDot, cx } from "./ui";
import { ConnectModal } from "./ConnectModal";

const NAV: { id: View; label: string }[] = [
  { id: "build", label: "Build" },
  { id: "experiments", label: "Experiments" },
  { id: "activity", label: "Activity" },
  { id: "integrations", label: "Integrations" },
];

export function Header() {
  const { view, setView, status } = useStore();
  const [connectOpen, setConnectOpen] = useState(false);

  const mode = status?.mode ?? "demo";
  const info = status?.info;
  const label =
    mode === "demo"
      ? "Simulator"
      : info?.projectName
        ? `${info.projectName} · ${info.environmentName ?? ""}`.trim()
        : "Flagsmith";

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-ink/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-5">
          {/* logo */}
          <div className="flex items-center gap-2.5">
            <span className="relative inline-flex h-7 w-12 items-center rounded-full bg-signal px-1 shadow-[0_0_22px_rgba(53,240,138,0.45)]">
              <motion.span
                layout
                transition={{ type: "spring", stiffness: 420, damping: 30 }}
                className="h-5 w-5 rounded-full bg-ink"
                style={{ marginLeft: 18 }}
              />
            </span>
            <div className="leading-none">
              <div className="font-display text-[17px] font-bold tracking-tight">
                Test<span className="text-gradient">Pilot</span>
              </div>
              <div className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.2em] text-mist">
                for Flagsmith
              </div>
            </div>
          </div>

          {/* nav */}
          <nav className="ml-6 hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <button
                key={item.id}
                onClick={() => setView(item.id)}
                className={cx(
                  "relative rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors",
                  view === item.id ? "text-white" : "text-mist hover:text-white/85",
                )}
              >
                {view === item.id && (
                  <motion.span
                    layoutId="nav-pill"
                    className="absolute inset-0 rounded-lg border border-white/10 bg-white/[0.07]"
                    transition={{ type: "spring", stiffness: 480, damping: 38 }}
                  />
                )}
                <span className="relative">{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2.5">
            <a
              href="https://github.com/Flagsmith/flagsmith"
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-[12px] text-mist transition-colors hover:border-amber/40 hover:text-amber sm:inline-flex"
              title="Star Flagsmith on GitHub - one random stater wins AirPods"
            >
              <Github size={13} /> Star Flagsmith
            </a>

            <button
              onClick={() => setConnectOpen(true)}
              className="glass inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[12.5px] transition-colors hover:border-signal/40"
              title="Connection settings"
            >
              <StatusDot tone={mode === "demo" ? "amber" : "signal"} pulse={mode !== "demo"} />
              <span className="max-w-[170px] truncate font-medium text-white/85">{label}</span>
              <Plug size={13} className="text-mist" />
            </button>
          </div>
        </div>

        {/* mobile nav */}
        <nav className="flex items-center gap-1 overflow-x-auto border-t border-white/[0.06] px-4 py-2 md:hidden">
          {NAV.map((item) => (
            <button
              key={item.id}
              onClick={() => setView(item.id)}
              className={cx(
                "whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-medium",
                view === item.id ? "bg-white/[0.09] text-white" : "text-mist",
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <ConnectModal open={connectOpen} onClose={() => setConnectOpen(false)} />
    </>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto mt-16 max-w-6xl border-t border-white/[0.07] px-5 py-8">
      <div className="flex flex-col items-start justify-between gap-4 text-[12px] text-mist sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <Zap size={13} className="text-signal" />
          <span>
            <span className="font-display font-semibold text-white/80">TestPilot</span> · Toggle Wars: The
            Flagsmith Experimentation Hackathon · Track 02
          </span>
        </div>
        <div className="flex items-center gap-4">
          <a
            className="inline-flex items-center gap-1.5 transition-colors hover:text-signal"
            href="https://docs.flagsmith.com/experimentation"
            target="_blank"
            rel="noreferrer"
          >
            <BookOpen size={13} /> Docs
          </a>
          <a
            className="inline-flex items-center gap-1.5 transition-colors hover:text-signal"
            href="https://github.com/Flagsmith/flagsmith"
            target="_blank"
            rel="noreferrer"
          >
            <Github size={13} /> Star Flagsmith
          </a>
        </div>
      </div>
    </footer>
  );
}
