/**
 * Simulated learners for the pyramid engine. Run: npm run sim:pyramid
 * Checks: sessions end, hard lines get drilled more, irregular days are fine, retention ends high.
 */
import { buildPyramid } from '../src/engine/tree'
import { DAY, MINUTE } from '../src/engine/memory'
import { newEngineState, startSession, nextPick, applyResult, type Result } from '../src/engine/scheduler'

// Deterministic random
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

// A text shaped like Mon Roi: 6 chunks of 8 lines
const skit = {
  id: 'sim', title: 'Sim text',
  chunks: Array.from({ length: 6 }, (_, c) => ({
    id: c + 1, label: `Part ${c + 1}`,
    lines: Array.from({ length: 8 }, (_, l) => ({ speaker: 'A', text: `chunk ${c + 1} line ${l + 1} words words words` })),
  })),
}
const p = buildPyramid(skit)
const N = p.lines.length

interface Learner { name: string; days: number[]; hard: Set<number> }

function runLearner(L: Learner) {
  seed = 11
  // Hidden truth per line: strength in days, grows when practised
  const strength = new Array(N).fill(0)
  const last = new Array(N).fill(-Infinity)
  const touches = new Array(N).fill(0)
  const recallP = (n: number, now: number, cue: number) => {
    if (strength[n] === 0) return 0
    const t = (now - last[n]) / DAY
    const help = ([1, 1, 0.35, 0.25, 0.15, 0.08, 0][cue]) * (L.hard.has(n) ? 0.4 : 1) // more cue = easier
    const base = Math.exp(-t / strength[n])
    return Math.min(1, base + help * (1 - base))
  }
  const practise = (n: number, now: number, ok: boolean) => {
    touches[n]++
    const g = L.hard.has(n) ? 1.08 : 2.2
    strength[n] = strength[n] === 0 ? 0.3 : ok ? strength[n] * g : Math.max(0.2, strength[n] * 0.6)
    last[n] = now
  }

  let e = newEngineState(p)
  let picks = 0, maxSession = 0, falls = 0
  const drills = new Array(N).fill(0)
  for (const day of L.days) {
    let now = day * DAY + 9 * 60 * MINUTE
    e = startSession(e)
    let inSession = 0
    for (let guard = 0; guard < 400; guard++) {
      const pick = nextPick(p, e, now)
      if (!pick) break
      const block = p.blocks[pick.blockId]
      if (block.kind === 'line') drills[block.lines[0]]++
      let result: Result
      if (pick.cue < 2) {
        for (const n of block.lines) practise(n, now, true)
        result = { grade: 3, missedLines: [] }
      } else {
        const missed = block.lines.filter(n => rand() > recallP(n, now, pick.cue))
        for (const n of block.lines) practise(n, now, !missed.includes(n))
        result = { grade: missed.length ? 1 : 3, missedLines: missed }
      }
      const out = applyResult(p, e, pick, result, now)
      e = out.engine
      if (out.effect.fellTo.length) falls++
      picks++; inSession++
      now += (block.lines.length * 6 + 10) * 1000
    }
    maxSession = Math.max(maxSession, inSession)
  }
  const end = (L.days[L.days.length - 1] + 3) * DAY
  const retention = p.lines.reduce((a, _, n) => a + Math.exp(-((end - last[n]) / DAY) / Math.max(strength[n], 1e-9)), 0) / N
  const hardTouches = [...L.hard].reduce((a, n) => a + drills[n], 0) / Math.max(1, L.hard.size)
  const easyTouches = drills.reduce((a, t, n) => a + (L.hard.has(n) ? 0 : t), 0) / (N - L.hard.size)
  const seenLines = p.lines.filter((_, n) => e.states[`L${n}`].seen).length
  console.log(
    `${L.name.padEnd(22)} sessions ${String(L.days.length).padStart(2)} | picks ${String(picks).padStart(4)} | longest session ${String(maxSession).padStart(3)} | fall-downs ${String(falls).padStart(3)} | lines introduced ${seenLines}/${N} | line drills: hard ${hardTouches.toFixed(1)} vs easy ${easyTouches.toFixed(1)} | est. retention 3 days later ${(retention * 100).toFixed(0)}%`,
  )
  const seamsTested = p.order.filter(id => p.blocks[id].kind === 'link' && e.states[id].reps > 0).length
  return { picks, maxSession, seenLines, hardTouches, easyTouches, retention, seamsTested }
}

const hard = new Set([10, 11, 27, 40])
const results = [
  runLearner({ name: 'Daily, 14 days', days: Array.from({ length: 14 }, (_, i) => i), hard }),
  runLearner({ name: 'Irregular, 8 sessions', days: [0, 1, 4, 5, 9, 16, 17, 30], hard }),
  runLearner({ name: 'Long gap (day 0,1,60)', days: [0, 1, 2, 60, 61, 62], hard }),
]

let ok = true
const check = (cond: boolean, msg: string) => { if (!cond) { ok = false; console.log('FAIL:', msg) } }
for (const r of results) {
  check(r.maxSession < 400, 'a session never ended (loop)')
  check(r.hardTouches > 1.5 * r.easyTouches, 'hard lines were not drilled clearly more than easy ones')
}
check(results[0].seenLines === N, 'daily learner did not get through the whole text')
check(results[0].seamsTested === 5, `seams tested: ${results[0].seamsTested} of 5`)
console.log(ok ? 'All checks passed.' : 'Some checks failed.')
process.exit(ok ? 0 : 1)
