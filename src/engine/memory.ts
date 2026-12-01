/**
 * Memory model per block, per person. Not tied to the calendar: a block is due when the
 * chance of remembering it has dropped below the target, however many days that took.
 *
 * Forgetting curve (power law, as in FSRS): R(t) = (1 + t / (9·S))^-1
 *   S = stability in days: the time it takes R to fall to 90%.
 *   With target 0.9 the next review is due after exactly S days.
 */

/** The cue ladder: most help → least help. The same ladder runs on every block size. */
export const CUES = ['read', 'speed', 'letters', 'fill20', 'fill50', 'fill80', 'recall'] as const
export type Cue = (typeof CUES)[number]
export const CUE_LABEL: Record<Cue, string> = {
  read: 'Read', speed: 'Speed read', letters: 'First letters',
  fill20: 'Fill 20%', fill50: 'Fill 50%', fill80: 'Fill 80%', recall: 'Free recall',
}
/** read and speed are exposure: they introduce a block but don't test memory. */
export const FIRST_RETRIEVAL_CUE = 2
export const isExposure = (cue: number) => cue < FIRST_RETRIEVAL_CUE

/** 1 = Again (missed), 2 = Hard, 3 = Good, 4 = Easy */
export type Grade = 1 | 2 | 3 | 4

export interface BlockState {
  seen: boolean
  /** Index into CUES: how much help this block needs next time. */
  cue: number
  /** Days for R to fall to 90%. */
  stability: number
  /** 1 (easy) … 10 (hard): how quickly this block grows. */
  difficulty: number
  lastReview: number | null
  dueAt: number | null
  reps: number
  lapses: number
  /** The last direct result (credit from a parent doesn't count). */
  lastGrade?: Grade
}

export const MINUTE = 60_000
export const DAY = 86_400_000

export const newState = (): BlockState => ({
  seen: false, cue: 0, stability: 0, difficulty: 5, lastReview: null, dueAt: null, reps: 0, lapses: 0,
})

export function retrievability(s: BlockState, now: number): number {
  if (!s.seen || s.lastReview === null || s.stability <= 0) return 0
  const days = Math.max(0, now - s.lastReview) / DAY
  return 1 / (1 + days / (9 * s.stability))
}

/** Days until R falls to the target. */
export function intervalDays(stability: number, target: number): number {
  return 9 * stability * (1 / target - 1)
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

export interface ReviewOptions {
  target: number
  /** Credit given without a direct test (a line that held inside a passed chunk). 0–1. */
  weight?: number
}

/**
 * Apply one result to a block. Returns a new state (never mutates).
 * - Exposure: marks the block seen, moves to the next cue, due again in a minute.
 * - Success: stability grows more when R was low (harder recall) and the cue gave less help;
 *   Good/Easy fade the cue one step.
 * - Miss: stability drops, one step more help, due again right away (relearn).
 */
export function review(prev: BlockState, cueUsed: number, grade: Grade, now: number, opts: ReviewOptions): BlockState {
  const s = { ...prev }
  const weight = opts.weight ?? 1

  if (isExposure(cueUsed)) {
    s.seen = true
    s.cue = Math.max(s.cue, cueUsed + 1)
    s.stability = Math.max(s.stability, 0.02) // ~30 min
    s.lastReview = now
    s.dueAt = now + MINUTE
    return s
  }

  const r = s.seen && s.lastReview !== null ? retrievability(s, now) : 0
  s.seen = true
  s.reps += 1
  if (weight >= 1) s.lastGrade = grade

  if (grade === 1) {
    s.lapses += 1
    s.difficulty = clamp(s.difficulty + 1, 1, 10)
    s.stability = Math.max(0.02, s.stability * 0.3)
    s.cue = Math.max(FIRST_RETRIEVAL_CUE, Math.min(s.cue, cueUsed) - 1)
    s.lastReview = now
    s.dueAt = now + MINUTE
    return s
  }

  s.difficulty = clamp(s.difficulty + (3 - grade) * 0.6 * weight, 1, 10)
  // Less help at test time = stronger evidence of memory
  const cueFactor = (cueUsed + 1) / CUES.length

  // First successful recall sets a starting stability (days), like FSRS's initial values
  if (prev.reps === 0) {
    const initial = { 2: 0.6, 3: 2, 4: 5 }[grade as 2 | 3 | 4]
    s.stability = Math.max(s.stability, initial * (0.4 + cueFactor) * weight)
    if (grade >= 3 && weight >= 1) s.cue = Math.min(CUES.length - 1, Math.max(s.cue, cueUsed + 1))
    s.lastReview = now
    s.dueAt = now + intervalDays(s.stability, opts.target) * DAY
    return s
  }

  const gradeFactor = grade === 2 ? 0.5 : grade === 4 ? 1.6 : 1
  const base = Math.max(s.stability, 0.05)
  const growth =
    Math.exp(1.2) * ((11 - s.difficulty) / 10) * Math.pow(base, -0.2) * (Math.exp((1 - r) * 1.6) - 1 + 0.15) *
    cueFactor * gradeFactor * weight
  s.stability = base * (1 + Math.max(0.1, growth))
  if (grade >= 3 && weight >= 1) s.cue = Math.min(CUES.length - 1, Math.max(s.cue, cueUsed + 1))
  s.lastReview = now
  s.dueAt = now + intervalDays(s.stability, opts.target) * DAY
  return s
}
