import React from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/* ---------------- button ---------------- */

type ButtonVariant = "primary" | "ghost" | "danger" | "violet" | "outline";

const buttonStyles: Record<ButtonVariant, string> = {
  primary:
    "bg-signal text-ink font-semibold hover:brightness-110 shadow-[0_0_28px_rgba(53,240,138,0.28)]",
  violet: "bg-violet text-white font-semibold hover:brightness-110 shadow-[0_0_28px_rgba(139,124,255,0.3)]",
  ghost: "bg-white/[0.06] text-white/90 hover:bg-white/[0.11] border border-white/10",
  outline: "border border-white/15 text-white/85 hover:border-white/30 hover:bg-white/[0.05]",
  danger: "bg-coral/15 text-coral border border-coral/40 hover:bg-coral/25",
};

export function Button({
  variant = "ghost",
  loading = false,
  disabled,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
}) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm transition-all duration-150",
        "disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98]",
        buttonStyles[variant],
        className,
      )}
    >
      {loading && <Loader2 size={15} className="animate-spin" />}
      {children}
    </button>
  );
}

/* ---------------- surfaces ---------------- */

export function Card({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx("glass rounded-2xl", className)}>
      {children}
    </div>
  );
}

export function Kicker({ children, tone = "signal" }: { children: React.ReactNode; tone?: "signal" | "violet" | "mist" | "coral" | "amber" }) {
  const tones = {
    signal: "text-signal",
    violet: "text-violet",
    mist: "text-mist",
    coral: "text-coral",
    amber: "text-amber",
  };
  return (
    <div className={cx("font-mono text-[11px] font-medium uppercase tracking-[0.22em]", tones[tone])}>
      {children}
    </div>
  );
}

export function Chip({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "signal" | "coral" | "violet" | "amber" | "mist";
  className?: string;
}) {
  const tones = {
    neutral: "bg-white/[0.07] text-white/75 border-white/10",
    signal: "bg-signal/12 text-signal border-signal/35",
    coral: "bg-coral/12 text-coral border-coral/35",
    violet: "bg-violet/12 text-violet border-violet/35",
    amber: "bg-amber/12 text-amber border-amber/35",
    mist: "bg-white/[0.04] text-mist border-white/10",
  };
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function StatusDot({ tone = "signal", pulse = false }: { tone?: "signal" | "coral" | "amber" | "mist" | "violet"; pulse?: boolean }) {
  const tones = {
    signal: "bg-signal",
    coral: "bg-coral",
    amber: "bg-amber",
    mist: "bg-mist",
    violet: "bg-violet",
  };
  return <span className={cx("inline-block h-2 w-2 rounded-full", tones[tone], pulse && "pulse-dot")} />;
}

/* ---------------- inputs ---------------- */

export const inputCls =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-white/30 " +
  "transition-colors focus:border-signal/60 focus:bg-white/[0.06] outline-none";

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-white/80">{label}</span>
        {hint && <span className="text-[11px] text-mist">{hint}</span>}
      </div>
      {children}
      {error && <div className="mt-1.5 text-[11px] text-coral">{error}</div>}
    </label>
  );
}

/* ---------------- toggle (the motif) ---------------- */

export function Toggle({
  on,
  onClick,
  size = "md",
  labeled = false,
}: {
  on: boolean;
  onClick?: () => void;
  size?: "sm" | "md" | "lg";
  labeled?: boolean;
}) {
  const dims = {
    sm: { w: 34, h: 19, knob: 13, shift: 15 },
    md: { w: 46, h: 25, knob: 19, shift: 21 },
    lg: { w: 64, h: 34, knob: 27, shift: 30 },
  }[size];

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cx(
        "relative inline-flex items-center rounded-full transition-colors duration-200",
        on ? "bg-signal" : "bg-white/12",
        onClick ? "cursor-pointer" : "cursor-default",
      )}
      style={{ width: dims.w, height: dims.h, padding: 2 }}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 560, damping: 32 }}
        className="rounded-full bg-ink"
        style={{ width: dims.knob, height: dims.knob, marginLeft: on ? dims.shift : 0 }}
      />
      {labeled && (
        <span className="absolute -right-14 top-1/2 -translate-y-1/2 font-mono text-[10px] uppercase tracking-widest text-mist">
          {on ? "on" : "off"}
        </span>
      )}
    </button>
  );
}

/* ---------------- misc ---------------- */

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2.5 text-sm text-mist">
      <Loader2 size={15} className="animate-spin text-signal" />
      {label}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="glass flex flex-col items-center justify-center gap-3 rounded-2xl px-8 py-14 text-center">
      <div className="float opacity-80">
        <Toggle on size="lg" />
      </div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="max-w-md text-sm leading-relaxed text-mist">{body}</p>
      {action}
    </div>
  );
}
