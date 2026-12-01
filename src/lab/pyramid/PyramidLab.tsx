/**
 * Pyramid lab: practise a real text on the adaptive engine and watch what it does.
 * The engine (src/engine) is the same code the app will use once this is approved.
 */
import { Fragment, useEffect, useMemo, useState } from 'react'
import type { Skit } from '@/types/skit'
import { supabase, isSupabaseAvailable } from '@/services/supabase/client'
import { SupabaseSkitService } from '@/services/supabase/SupabaseSkitService'
import { LocalSkitService } from '@/services/local/LocalSkitService'
import { buildPyramid, type Pyramid } from '@/engine/tree'
import { CUES, CUE_LABEL, DAY, MINUTE, retrievability, intervalDays, type BlockState } from '@/engine/memory'
import {
  DEFAULT_SETTINGS, newEngineState, startSession, nextPick, applyResult, nextDueAt,
  isReady, type EngineState, type Pick, type Result,
} from '@/engine/scheduler'
import { Exercise } from './Exercise'
import { loadLab, saveLab, clearLab, type LogEntry } from './storage'

const HOUR = 60 * MINUTE

function fmtSpan(ms: number): string {
  const m = Math.round(Math.abs(ms) / MINUTE)
  if (m < 60) return `${m} min`
  const h = m / 60
  if (h < 48) return `${Math.round(h)} h`
  return `${Math.round(h / 24)} days`
}

function strength(s: BlockState, now: number, ready: boolean): { cls: string; label: string } {
  if (!s.seen) return { cls: 'bg-slate-100 text-slate-400 border-slate-200', label: 'not started' }
  if (!ready) return { cls: 'bg-slate-100 text-slate-500 border-slate-200', label: 'waits for new chunks' }
  if (s.lastGrade === 1) return { cls: 'bg-rose-100 text-rose-800 border-rose-300', label: 'missed' }
  const r = retrievability(s, now)
  if (r >= 0.9) return { cls: 'bg-emerald-100 text-emerald-800 border-emerald-300', label: `${Math.round(r * 100)}%` }
  if (r >= 0.75) return { cls: 'bg-amber-100 text-amber-800 border-amber-300', label: `${Math.round(r * 100)}%` }
  return { cls: 'bg-rose-100 text-rose-800 border-rose-300', label: `${Math.round(r * 100)}%` }
}

export function PyramidLab() {
  const [skits, setSkits] = useState<Skit[]>([])
  const [signedIn, setSignedIn] = useState(false)
  const [textId, setTextId] = useState<string>(() => localStorage.getItem('memoria-lab:pyramid:last') ?? '')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    (async () => {
      let list: Skit[] = []
      try {
        const session = isSupabaseAvailable ? (await supabase.auth.getSession()).data.session : null
        setSignedIn(!!session)
        list = session ? await new SupabaseSkitService().listSkits() : await new LocalSkitService().listSkits()
      } catch (e) {
        console.warn('[Lab] could not load texts:', e)
        list = await new LocalSkitService().listSkits()
      }
      setSkits(list)
      setLoading(false)
    })()
  }, [])

  const skit = skits.find(s => s.id === textId) ?? skits[0]
  useEffect(() => { if (skit) localStorage.setItem('memoria-lab:pyramid:last', skit.id) }, [skit])

  if (loading) return <Shell><p className="text-slate-500">Loading texts…</p></Shell>
  if (!skit) return <Shell><p className="text-slate-500">No texts found. Add one in the app first.</p></Shell>

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select value={skit.id} onChange={e => setTextId(e.target.value)}
          className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-[16px]">
          {skits.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
        <span className="text-xs text-slate-500">{signedIn ? 'Your texts (signed in)' : 'Texts on this device'}</span>
      </div>
      <LabForText key={skit.id} skit={skit} />
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="max-w-3xl mx-auto px-4 py-5">
        <div className="flex items-baseline justify-between mb-1">
          <h1 className="text-xl font-bold">Pyramid lab</h1>
          <a href="/" className="text-sm text-emerald-700 font-semibold">← Memoria</a>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Adaptive practice, no calendar: whatever is closest to being forgotten comes up, starting with the biggest block.
          A miss drops to the part that failed, then climbs back up. Lab progress stays in this browser only.
        </p>
        {children}
      </div>
    </div>
  )
}

function LabForText({ skit }: { skit: Skit }) {
  const p: Pyramid = useMemo(() => buildPyramid(skit), [skit])
  const saved = useMemo(() => loadLab(skit.id), [skit.id])
  const [engine, setEngine] = useState<EngineState>(() => {
    const e = saved?.engine
    // A text edited since: start over rather than mix old and new lines
    return e && p.order.every(id => e.states[id]) ? startSession(e) : newEngineState(p)
  })
  const [offset, setOffset] = useState(saved?.offset ?? 0)
  const [log, setLog] = useState<LogEntry[]>(saved?.log ?? [])
  const [tick, setTick] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [lastEffect, setLastEffect] = useState<string | null>(null)

  // Re-read the clock on every render; the ticker re-renders twice a minute so 'due' stays current
  void tick
  const now = Date.now() + offset
  useEffect(() => { const t = setInterval(() => setTick(x => x + 1), 30_000); return () => clearInterval(t) }, [])
  useEffect(() => { saveLab(skit.id, { engine, offset, log }) }, [skit.id, engine, offset, log])

  const pick: Pick | null = useMemo(() => nextPick(p, engine, now), [p, engine, now])
  const attempt = engine.states[pick?.blockId ?? 'T']?.reps ?? 0

  const handleResult = (r: Result) => {
    if (!pick) return
    const { engine: next, effect } = applyResult(p, engine, pick, r, now)
    const block = p.blocks[pick.blockId]
    setEngine(next)
    setLastEffect(effect.summary)
    setLog(l => [{
      at: now, block: block.label, cue: CUE_LABEL[CUES[pick.cue]],
      outcome: r.missedLines.length ? `missed ${r.missedLines.length} line(s)` : ['', 'again', 'hard', 'good', 'easy'][r.grade],
      effect: effect.summary,
    }, ...l].slice(0, 40))
  }

  const jump = (ms: number) => { setOffset(o => o + ms); setEngine(e => startSession(e)); setLastEffect(null) }
  const due = nextDueAt(p, engine)
  const focusIds = new Set(engine.focus.map(f => f.id))

  return (
    <div>
      {/* Lab clock */}
      <div className="flex flex-wrap items-center gap-1.5 mb-4 text-xs">
        <span className="text-slate-600 mr-1">
          Lab clock: <b>{new Date(now).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</b>
          {offset > 0 && <span className="text-slate-400"> (+{fmtSpan(offset)})</span>}
        </span>
        {[['+1 h', HOUR], ['+1 day', DAY], ['+1 week', 7 * DAY]].map(([l, ms]) => (
          <button key={l as string} onClick={() => jump(ms as number)} className="px-2 py-1 rounded-md border border-slate-300 bg-white cursor-pointer">{l}</button>
        ))}
        {offset > 0 && <button onClick={() => { setOffset(0) }} className="px-2 py-1 rounded-md text-slate-500 cursor-pointer">Real time</button>}
        <button onClick={() => { if (confirm('Start this text over in the lab? (App progress is not affected.)')) { clearLab(skit.id); setEngine(newEngineState(p)); setLog([]); setOffset(0); setLastEffect(null) } }}
          className="ml-auto px-2 py-1 rounded-md text-rose-600 cursor-pointer">Start over</button>
      </div>

      {/* Practice card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 mb-4 shadow-sm">
        {lastEffect && <p className="text-xs text-slate-600 bg-slate-100 rounded-lg px-3 py-2 mb-3">↳ {lastEffect}</p>}
        {pick ? (
          <>
            <div className="flex flex-wrap items-baseline gap-2 mb-1">
              <h2 className="text-base font-bold">{p.blocks[pick.blockId].label}</h2>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">{CUE_LABEL[CUES[pick.cue]]}</span>
            </div>
            <p className="text-xs text-slate-500 mb-3">Why this: {pick.why}</p>
            <Exercise
              key={`${pick.blockId}-${pick.cue}-${attempt}-${log.length}`}
              lines={p.blocks[pick.blockId].lines.map(n => ({ n, line: p.lines[n] }))}
              cue={pick.cue}
              seed={attempt * 7919 + pick.blockId.length * 31 + log.length}
              onDone={handleResult}
            />
          </>
        ) : (
          <div>
            <h2 className="text-base font-bold mb-1">All caught up</h2>
            <p className="text-sm text-slate-600 mb-3">
              {due ? `Next block comes due in ${fmtSpan(due - now)}.` : 'Nothing scheduled yet.'} New chunks this session: {engine.sessionNewChunks}/{DEFAULT_SETTINGS.newChunksPerSession}.
            </p>
            <div className="flex flex-wrap gap-2">
              {due && <button onClick={() => jump(Math.max(0, due - now) + MINUTE)} className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold cursor-pointer">Jump to then</button>}
              <button onClick={() => { setEngine(e => startSession(e)); setLastEffect(null) }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold cursor-pointer">New session (more new chunks)</button>
            </div>
          </div>
        )}
      </div>

      {/* The pyramid */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold">The pyramid</h3>
          <span className="text-[11px] text-slate-500">Colour = chance you still have it · dashed = queued after a miss</span>
        </div>
        <BlockPill id="T" p={p} engine={engine} now={now} current={pick?.blockId} focus={focusIds} onSelect={setSelected} wide />
        {p.order.some(id => p.blocks[id].kind === 'link') && (
          <div className="flex flex-wrap gap-1 my-2">
            {p.order.filter(id => p.blocks[id].kind === 'link').map(id => (
              <BlockPill key={id} id={id} p={p} engine={engine} now={now} current={pick?.blockId} focus={focusIds} onSelect={setSelected} small />
            ))}
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {p.blocks.T.children.map(cid => (
            <div key={cid} className="rounded-xl border border-slate-100 p-2">
              <BlockPill id={cid} p={p} engine={engine} now={now} current={pick?.blockId} focus={focusIds} onSelect={setSelected} wide />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {p.blocks[cid].children.map(lid => (
                  <BlockPill key={lid} id={lid} p={p} engine={engine} now={now} current={pick?.blockId} focus={focusIds} onSelect={setSelected} small />
                ))}
              </div>
            </div>
          ))}
        </div>
        {selected && <Details id={selected} p={p} engine={engine} now={now} onClose={() => setSelected(null)} />}
      </div>

      {/* Log */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-bold mb-2">What happened</h3>
        {log.length === 0 ? <p className="text-xs text-slate-500">Nothing yet.</p> : (
          <ul className="space-y-1.5">
            {log.map((l, i) => (
              <li key={i} className="text-xs text-slate-700">
                <span className="text-slate-400">{new Date(l.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>{' '}
                <b>{l.block}</b> · {l.cue} · {l.outcome} — <span className="text-slate-500">{l.effect}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function BlockPill({ id, p, engine, now, current, focus, onSelect, wide, small }: {
  id: string; p: Pyramid; engine: EngineState; now: number; current?: string; focus: Set<string>
  onSelect: (id: string) => void; wide?: boolean; small?: boolean
}) {
  const b = p.blocks[id]
  const s = engine.states[id]
  const st = strength(s, now, isReady(p, engine, id))
  const isCurrent = current === id
  const label = small ? b.label.replace('Line ', '').replace('Seam ', '↔ ') : b.label
  return (
    <button onClick={() => onSelect(id)} title={`${b.label}: ${st.label}`}
      className={`${wide ? 'w-full text-left' : ''} ${small ? 'px-1.5 py-0.5 text-[11px]' : 'px-2.5 py-1.5 text-xs'} rounded-md border font-semibold cursor-pointer
        ${st.cls} ${focus.has(id) ? 'border-dashed border-2 border-indigo-500' : ''} ${isCurrent ? 'ring-2 ring-indigo-600 ring-offset-1' : ''}`}>
      {label}{!small && <span className="font-normal opacity-70"> · {st.label}{s.seen ? ` · ${CUE_LABEL[CUES[s.cue]]}` : ''}</span>}
    </button>
  )
}

function Details({ id, p, engine, now, onClose }: { id: string; p: Pyramid; engine: EngineState; now: number; onClose: () => void }) {
  const b = p.blocks[id]
  const s = engine.states[id]
  const rows: [string, string][] = s.seen ? [
    ['Chance you still have it', `${Math.round(retrievability(s, now) * 100)}%`],
    ['Next exercise', CUE_LABEL[CUES[s.cue]]],
    ['Holds for (to 90%)', fmtSpan(intervalDays(s.stability, DEFAULT_SETTINGS.target) * DAY)],
    ['Due', s.dueAt === null ? '—' : s.dueAt <= now ? 'now' : `in ${fmtSpan(s.dueAt - now)}`],
    ['Tested / missed', `${s.reps} / ${s.lapses}`],
    ['Difficulty (1–10)', s.difficulty.toFixed(1)],
  ] : [['Status', 'Not introduced yet']]
  return (
    <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
      <div className="flex justify-between mb-1">
        <b className="text-sm">{b.label}</b>
        <button onClick={onClose} className="text-xs text-slate-500 cursor-pointer">Close</button>
      </div>
      {b.kind === 'line' && <p dir="auto" className="text-sm text-slate-700 mb-2">{p.lines[b.lines[0]].text}</p>}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
        {rows.map(([k, v]) => <Fragment key={k}><dt className="text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></Fragment>)}
      </dl>
    </div>
  )
}
