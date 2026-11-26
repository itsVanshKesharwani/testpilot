/**
 * Bayesian verdict engine.
 *
 * For each variation we model conversions as a Beta posterior and estimate
 * P(variant is best) by Monte-Carlo sampling. This mirrors what Flagsmith's
 * own stats engine reports (win probability), and is also what powers the
 * demo simulator so the dashboard shows honest-looking numbers.
 *
 * A conversion is a Bernoulli trial per exposed identity:
 *   posterior ~ Beta(1 + conversions, 1 + exposures - conversions)
 */

export interface PosteriorSample {
  key: string;
  mean: number;
}

/** Standard normal sample via Box-Muller. */
function randn(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Sample from Gamma(shape, 1) using Marsaglia-Tsang (shape >= 1) then boost for shape < 1. */
function randGamma(shape: number, rng: () => number): number {
  if (shape < 1) {
    const u = rng();
    return randGamma(1 + shape, rng) * Math.pow(u, 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = randn(rng);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng();
    if (u < 1 - 0.0331 * x * x * x * x) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** Deterministic RNG (mulberry32) so demo results are reproducible. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface VariantStat {
  key: string;
  exposures: number;
  conversions: number;
}

export interface Verdict {
  /** P(key is best) for every variant, sums to ~1. */
  probabilityBest: Record<string, number>;
  /** P(key beats control) - null when key IS control. */
  beatsControl: Record<string, number>;
  /** Highest-probability variant key. */
  winner: string;
  /** Winner's probability of being best. */
  winnerProbability: number;
  /** Winner vs control relative lift (null if winner is control or no data). */
  lift: number | null;
  /** Human-readable verdict. */
  verdict: string;
  /** True when there is not enough data yet. */
  insufficientData: boolean;
}

export function computeVerdict(
  stats: VariantStat[],
  controlKey: string,
  opts: { samples?: number; rng?: () => number; minExposures?: number } = {},
): Verdict | null {
  const samples = opts.samples ?? 4000;
  const minExposures = opts.minExposures ?? 20;
  const rng = opts.rng ?? seededRng(Date.now() >>> 0);

  const totalExposures = stats.reduce((s, v) => s + v.exposures, 0);
  if (!stats.length || totalExposures < minExposures) {
    return null;
  }

  const keys = stats.map((s) => s.key);
  const wins: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  const beats: Record<string, number> = Object.fromEntries(
    keys.filter((k) => k !== controlKey).map((k) => [k, 0]),
  );

  for (let i = 0; i < samples; i++) {
    let bestKey = keys[0];
    let bestVal = -Infinity;
    const draws: Record<string, number> = {};
    for (const s of stats) {
      const a = 1 + s.conversions;
      const b = 1 + Math.max(0, s.exposures - s.conversions);
      const x = randGamma(a, rng);
      const y = randGamma(b, rng);
      const p = x / (x + y);
      draws[s.key] = p;
      if (p > bestVal) {
        bestVal = p;
        bestKey = s.key;
      }
    }
    wins[bestKey] += 1;
    const controlDraw = draws[controlKey];
    if (controlDraw !== undefined) {
      for (const k of keys) {
        if (k === controlKey) continue;
        if (draws[k] > controlDraw) beats[k] += 1;
      }
    }
  }

  const probabilityBest: Record<string, number> = {};
  for (const k of keys) probabilityBest[k] = wins[k] / samples;
  const beatsControl: Record<string, number> = {};
  for (const k of Object.keys(beats)) beatsControl[k] = beats[k] / samples;

  const winner = keys.reduce((best, k) => (probabilityBest[k] > probabilityBest[best] ? k : best), keys[0]);
  const winnerProbability = probabilityBest[winner];

  const byKey = Object.fromEntries(stats.map((s) => [s.key, s]));
  const control = byKey[controlKey];
  let lift: number | null = null;
  if (control && control.exposures > 0 && winner !== controlKey) {
    const controlRate = control.conversions / control.exposures;
    const winnerStat = byKey[winner];
    if (winnerStat && winnerStat.exposures > 0 && controlRate > 0) {
      const winnerRate = winnerStat.conversions / winnerStat.exposures;
      lift = (winnerRate - controlRate) / controlRate;
    }
  }

  const insufficientData = totalExposures < 100;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  let verdict: string;
  if (insufficientData) {
    verdict = `Early days: ${totalExposures} exposures so far. "${winner}" leads at ${pct(
      winnerProbability,
    )} probability of being best - keep the experiment running.`;
  } else if (winner === controlKey) {
    verdict = `Control is still the safest bet (${pct(winnerProbability)} probability of being best). No winner yet.`;
  } else if (winnerProbability >= 0.95) {
    verdict = `"${winner}" wins with ${pct(winnerProbability)} probability${
      lift !== null ? ` and ${lift >= 0 ? "+" : ""}${(lift * 100).toFixed(1)}% lift vs control` : ""
    }. Ship it with the same flag.`;
  } else if (winnerProbability >= 0.8) {
    verdict = `"${winner}" is ahead at ${pct(winnerProbability)}, but that is not decisive yet. Let it run longer.`;
  } else {
    verdict = `Too close to call: "${winner}" at ${pct(winnerProbability)}. Collect more evidence.`;
  }

  return {
    probabilityBest,
    beatsControl,
    winner,
    winnerProbability,
    lift,
    verdict,
    insufficientData,
  };
}
