/**
 * Picks what to practise next, and reacts to each result.
 *
 * - Top-down: of the blocks that are due, test the highest one (text, then seams, chunks, lines).
 *   One probe on a big block checks everything under it.
 * - Fall down: a miss is traced to the chunk(s)/line(s) that failed. Those get practised
 *   (with more help), the parent is queued for a re-test.
 * - Climb up: once the weak block holds, the parent is re-tested, then its parent.
 * - New material comes in a few chunks per session, after what is due.
 * No calendar: "due" = chance of remembering below the target, whenever that happens.
 */

import { type Pyramid, LEVEL, TEXT_ID, failingChildren } from './tree'
import {
  type BlockState, type Grade, newState, review, retrievability, isExposure,
  FIRST_RETRIEVAL_CUE, CUES, CUE_LABEL, MINUTE,
} from './memory'

export interface EngineSettings {
  /** Chance of remembering a block should not fall below this before it is reviewed. */
  target: number
  /** New chunks introduced per session. */
  newChunksPerSession: number
  /** A line missed this many times in a row is left for later instead of drilled on. */
  maxTriesInARow: number
}

export const DEFAULT_SETTINGS: EngineSettings = { target: 0.9, newChunksPerSession: 2, maxTriesInARow: 3 }

export type FocusReason = 'fell' | 'recheck'

export interface FocusItem { id: string; reason: FocusReason; from: string }

export interface EngineState {
  states: Record<string, BlockState>
  /** Fall-down / climb-up stack; last item is worked on next. */
  focus: FocusItem[]
  /** Session bookkeeping */
  sessionNewChunks: number
  triesInARow: Record<string, number>
}

export interface Pick {
  blockId: string
  cue: number
  why: string
}

export interface Result {
  grade: Grade
  /** Flat line numbers that were missed (empty when everything was right). */
  missedLines: number[]
}

export interface ResultEffect {
  /** Plain-language summary of what the engine did with the result. */
  summary: string
  fellTo: string[]
}

export function newEngineState(p: Pyramid): EngineState {
  const states: Record<string, BlockState> = {}
  for (const id of p.order) states[id] = newState()
  return { states, focus: [], sessionNewChunks: 0, triesInARow: {} }
}

export function startSession(e: EngineState): EngineState {
  return { ...e, focus: [], sessionNewChunks: 0, triesInARow: {} }
}

const pct = (x: number) => `${Math.round(x * 100)}%`

/** Items coming due within this window are taken now, so a session doesn't stall on short waits. */
export const LEARN_AHEAD = 20 * MINUTE

function isDue(s: BlockState, now: number): boolean {
  return s.seen && s.dueAt !== null && now + LEARN_AHEAD >= s.dueAt
}

/** A block can only be tested once everything it covers has been introduced. */
export function isReady(p: Pyramid, e: EngineState, id: string): boolean {
  const b = p.blocks[id]
  if (b.kind === 'line') return e.states[id].seen
  return b.lines.every(n => e.states[`L${n}`].seen)
}

export function nextPick(p: Pyramid, e: EngineState, now: number, settings = DEFAULT_SETTINGS): Pick | null {
  // 1. Finish a fall-down / climb-up first
  const top = e.focus[e.focus.length - 1]
  if (top) {
    const from = p.blocks[top.from].label
    return {
      blockId: top.id,
      cue: Math.max(FIRST_RETRIEVAL_CUE, e.states[top.id].cue),
      why: top.reason === 'fell'
        ? `Missed inside ${from}, so practising just this part.`
        : `This part now holds, so re-testing ${p.blocks[top.id].label} as a whole.`,
    }
  }

  // 2. Highest due block (ties: the one most likely forgotten)
  const due = p.order
    .filter(id => isDue(e.states[id], now) && isReady(p, e, id))
    .sort((a, b) =>
      LEVEL[p.blocks[a].kind] - LEVEL[p.blocks[b].kind] ||
      retrievability(e.states[a], now) - retrievability(e.states[b], now))
  if (due.length) {
    const id = due[0]
    const s = e.states[id]
    const r = retrievability(s, now)
    return {
      blockId: id,
      cue: s.cue,
      why: isExposure(s.cue)
        ? `New: next step of getting to know it (${CUE_LABEL[CUES[s.cue]]}).`
        : s.reps === 0
          ? 'First test of this block, right after getting to know it.'
          : `Due: about ${pct(r)} chance you still have it (target ${pct(settings.target)}). Testing the biggest due block first.`,
    }
  }

  // 3. Introduce new material
  if (!e.states[TEXT_ID].seen) {
    return { blockId: TEXT_ID, cue: 0, why: 'New text: read it through once to get the whole shape.' }
  }
  if (e.sessionNewChunks < settings.newChunksPerSession) {
    const next = p.order.find(id => p.blocks[id].kind === 'chunk' && !e.states[id].seen)
    if (next) return { blockId: next, cue: 0, why: `New chunk (${e.sessionNewChunks + 1} of ${settings.newChunksPerSession} this session).` }
  }
  return null
}

/** When the next block becomes due (for "come back in …"). */
export function nextDueAt(p: Pyramid, e: EngineState): number | null {
  let min: number | null = null
  for (const id of p.order) {
    const d = e.states[id].dueAt
    if (e.states[id].seen && d !== null && isReady(p, e, id) && (min === null || d < min)) min = d
  }
  return min
}

export function applyResult(
  p: Pyramid, e0: EngineState, pick: Pick, result: Result, now: number, settings = DEFAULT_SETTINGS,
): { engine: EngineState; effect: ResultEffect } {
  const e: EngineState = { ...e0, states: { ...e0.states }, focus: [...e0.focus], triesInARow: { ...e0.triesInARow } }
  const block = p.blocks[pick.blockId]
  const opts = { target: settings.target }
  const missed = result.missedLines.filter(n => block.lines.includes(n))
  const grade: Grade = missed.length > 0 ? 1 : result.grade

  // Introducing a chunk also introduces its lines (they were just read)
  if (isExposure(pick.cue)) {
    e.states[block.id] = review(e.states[block.id], pick.cue, 3, now, opts)
    if (block.kind === 'chunk' && pick.cue === 0) {
      e.sessionNewChunks += 1
      for (const c of block.children) {
        e.states[c] = { ...review(e.states[c], 1, 3, now, opts), cue: FIRST_RETRIEVAL_CUE }
      }
      // A seam starts once both chunks around it are known; first test an hour later,
      // so it doesn't jump ahead of the new chunk's own first test
      for (const id of p.order) {
        const k = p.blocks[id]
        if (k.kind !== 'link' || e.states[id].seen || !isReady(p, e, id)) continue
        e.states[id] = { ...review(e.states[id], 1, 3, now, opts), cue: FIRST_RETRIEVAL_CUE, dueAt: now + 60 * MINUTE }
      }
    }
    popIfTop(e, block.id)
    return { engine: e, effect: { summary: `Introduced ${block.label}.`, fellTo: [] } }
  }

  e.states[block.id] = review(e.states[block.id], pick.cue, grade, now, opts)

  if (grade > 1) {
    // What held inside the block gets light credit, and isn't scheduled on its own before the
    // block's next test: that test checks it again. Only parts that slip get their own drills.
    creditChildren(p, e, block.children, e.states[block.id].dueAt, pick.cue, now, opts)
    delete e.triesInARow[block.id]
    popIfTop(e, block.id)
    return { engine: e, effect: { summary: `${block.label} held.`, fellTo: [] } }
  }

  // Missed. Anything missed several times in a row is parked briefly instead of looping.
  const tries = (e.triesInARow[block.id] ?? 0) + 1
  e.triesInARow[block.id] = tries
  if (tries >= settings.maxTriesInARow) {
    popIfTop(e, block.id)
    delete e.triesInARow[block.id]
    e.states[block.id] = { ...e.states[block.id], dueAt: now + LEARN_AHEAD + 10 * MINUTE }
    return { engine: e, effect: { summary: `${block.label} is still slipping. Leaving it for a little while; it comes back soon.`, fellTo: [] } }
  }

  if (block.kind === 'line') {
    if (!e.focus.some(f => f.id === block.id)) e.focus.push({ id: block.id, reason: 'fell', from: block.id })
    return { engine: e, effect: { summary: `${block.label} slipped. Again, with a bit more help.`, fellTo: [] } }
  }

  // Bigger block: fall to the children that failed; re-test this block afterwards
  const fell = failingChildren(p, block.id, missed.length ? missed : block.lines)
  const childIds = block.kind === 'text' || missed.length ? fell : block.children
  for (const c of childIds) {
    if (e.states[c].seen) e.states[c] = review(e.states[c], pick.cue, 1, now, opts)
  }
  creditChildren(p, e, block.children.filter(c => !childIds.includes(c)), null, pick.cue, now, opts)
  popIfTop(e, block.id)
  e.focus.push({ id: block.id, reason: 'recheck', from: block.id })
  // Push in reverse so the first failing child is worked on first
  for (const c of [...childIds].reverse()) e.focus.push({ id: c, reason: 'fell', from: block.id })
  const names = childIds.map(c => p.blocks[c].label)
  return {
    engine: e,
    effect: { summary: `Missed in ${names.join(', ')}. Practising ${names.length > 1 ? 'those' : 'that'} first, then ${block.label} again.`, fellTo: childIds },
  }
}

function creditChildren(
  p: Pyramid, e: EngineState, ids: string[], notBefore: number | null, cue: number, now: number,
  opts: { target: number }, weight = 0.5,
) {
  for (const c of ids) {
    if (!e.states[c].seen) continue
    const credited = review(e.states[c], cue, 3, now, { ...opts, weight })
    const dueAt = notBefore !== null && credited.dueAt !== null ? Math.max(credited.dueAt, notBefore) : credited.dueAt
    e.states[c] = { ...credited, dueAt }
    // The parts inside it held too: same rule, one level further down
    creditChildren(p, e, p.blocks[c].children, dueAt, cue, now, opts, weight / 2)
  }
}

function popIfTop(e: EngineState, id: string) {
  const top = e.focus[e.focus.length - 1]
  if (top && top.id === id) e.focus.pop()
}
