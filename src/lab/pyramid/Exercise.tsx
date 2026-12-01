/**
 * One exercise, on any block size. The cue decides how much help is shown.
 * Every exercise ends with a Result: a grade and which lines were missed.
 */
import { useEffect, useMemo, useState } from 'react'
import type { PyramidLine } from '@/engine/tree'
import { CUES, type Cue, type Grade } from '@/engine/memory'
import type { Result } from '@/engine/scheduler'

interface Props {
  lines: { n: number; line: PyramidLine }[]
  cue: number
  /** Changes each attempt so fill blanks move around. */
  seed: number
  onDone: (r: Result) => void
}

const normalize = (w: string) =>
  w.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

const firstLetters = (text: string) =>
  text.split(/(\s+)/).map(t => (/\s/.test(t) ? t : t.replace(/^([^\p{L}\p{N}]*)([\p{L}\p{N}])[\p{L}\p{N}'’-]*/u, '$1$2'))).join('')

function rng(seed: number) {
  let s = (seed % 2147483646) + 1
  return () => ((s = (s * 16807) % 2147483647) / 2147483647)
}

const btn = 'px-3 py-2 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-40'
const primary = `${btn} bg-emerald-600 text-white`
const secondary = `${btn} border border-slate-300 bg-white text-slate-700`

export function Exercise({ lines, cue, seed, onDone }: Props) {
  const name: Cue = CUES[cue]
  if (name === 'read') return <ReadEx lines={lines} onDone={onDone} />
  if (name === 'speed') return <SpeedEx lines={lines} onDone={onDone} />
  if (name === 'letters' || name === 'recall') return <RecallEx lines={lines} letters={name === 'letters'} onDone={onDone} />
  const ratio = name === 'fill20' ? 0.2 : name === 'fill50' ? 0.5 : 0.8
  return <FillEx key={seed} lines={lines} ratio={ratio} seed={seed} onDone={onDone} />
}

function LineText({ speaker, children }: { speaker?: string; children: React.ReactNode }) {
  return (
    <p dir="auto" className="text-[16px] leading-relaxed text-slate-800">
      {speaker && speaker !== 'PERFORMER' && <span className="font-semibold text-pink-700">{speaker}: </span>}
      {children}
    </p>
  )
}

function ReadEx({ lines, onDone }: Pick<Props, 'lines' | 'onDone'>) {
  return (
    <div>
      <p className="text-xs text-slate-500 mb-2">Read it through once, for meaning. No need to memorise yet.</p>
      <div className="space-y-1 mb-3">{lines.map(({ n, line }) => <LineText key={n} speaker={line.speaker}>{line.text}</LineText>)}</div>
      <button className={primary} onClick={() => onDone({ grade: 3, missedLines: [] })}>I've read it</button>
    </div>
  )
}

function SpeedEx({ lines, onDone }: Pick<Props, 'lines' | 'onDone'>) {
  const words = useMemo(() => lines.flatMap(l => l.line.text.split(/\s+/).filter(Boolean)), [lines])
  const [i, setI] = useState(0)
  const [running, setRunning] = useState(true)
  useEffect(() => {
    if (!running || i >= words.length) return
    const t = setTimeout(() => setI(x => x + 1), 60000 / 220)
    return () => clearTimeout(t)
  }, [i, running, words.length])
  const done = i >= words.length
  return (
    <div>
      <p className="text-xs text-slate-500 mb-2">Words flash one at a time (220 a minute). Just follow along.</p>
      <div dir="auto" className="h-20 flex items-center justify-center rounded-xl bg-slate-900 text-white text-2xl font-semibold mb-3">
        {done ? '✓' : words[i]}
      </div>
      <div className="flex gap-2">
        {!done && <button className={secondary} onClick={() => setRunning(r => !r)}>{running ? 'Pause' : 'Resume'}</button>}
        {done && <button className={secondary} onClick={() => { setI(0); setRunning(true) }}>Again</button>}
        <button className={primary} onClick={() => onDone({ grade: 3, missedLines: [] })}>{done ? 'Done' : 'Skip to done'}</button>
      </div>
    </div>
  )
}

/** First letters (with help) or free recall (no help): say it, reveal, tap what slipped. */
function RecallEx({ lines, letters, onDone }: Pick<Props, 'lines' | 'onDone'> & { letters: boolean }) {
  const [revealed, setRevealed] = useState(false)
  const [missed, setMissed] = useState<Set<number>>(new Set())
  const toggle = (n: number) => setMissed(m => { const x = new Set(m); x.has(n) ? x.delete(n) : x.add(n); return x })
  const finish = (grade: Grade) => onDone({ grade, missedLines: [...missed] })
  return (
    <div>
      <p className="text-xs text-slate-500 mb-2">
        {letters ? 'Say each line out loud from the first letters.' : 'Say it from memory, out loud.'} Then reveal and tap any line you got wrong.
      </p>
      <div className="space-y-1 mb-3">
        {lines.map(({ n, line }, i) => (
          <button key={n} disabled={!revealed} onClick={() => toggle(n)}
            className={`block w-full text-left rounded-lg px-2 py-1 ${missed.has(n) ? 'bg-rose-100 ring-1 ring-rose-400' : revealed ? 'hover:bg-slate-100' : ''}`}>
            <LineText speaker={line.speaker}>
              {revealed ? line.text : letters ? firstLetters(line.text) : <span className="text-slate-400">Line {i + 1} …</span>}
            </LineText>
          </button>
        ))}
      </div>
      {!revealed ? (
        <button className={primary} onClick={() => setRevealed(true)}>Reveal</button>
      ) : missed.size > 0 ? (
        <button className={`${btn} bg-rose-600 text-white`} onClick={() => finish(1)}>
          {missed.size} line{missed.size > 1 ? 's' : ''} slipped
        </button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button className={secondary} onClick={() => finish(2)}>Right, but hard</button>
          <button className={primary} onClick={() => finish(3)}>All right</button>
          <button className={secondary} onClick={() => finish(4)}>Easy</button>
        </div>
      )}
    </div>
  )
}

function FillEx({ lines, ratio, seed, onDone }: Pick<Props, 'lines' | 'onDone' | 'seed'> & { ratio: number }) {
  const tokens = useMemo(() => {
    const r = rng(seed)
    return lines.map(({ n, line }) =>
      line.text.split(/(\s+)/).map(t => ({ t, blank: /[\p{L}\p{N}]{2,}/u.test(t) && r() < ratio })).map((x, i) => ({ ...x, n, i })))
  }, [lines, ratio, seed])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [checked, setChecked] = useState(false)
  const right = (k: string, word: string) => normalize(answers[k] ?? '') === normalize(word)
  const missedLines = useMemo(() => {
    if (!checked) return []
    return [...new Set(tokens.flat().filter(x => x.blank && !right(`${x.n}-${x.i}`, x.t)).map(x => x.n))]
  }, [checked, tokens, answers])
  return (
    <div>
      <p className="text-xs text-slate-500 mb-2">Type the missing words ({Math.round(ratio * 100)}% hidden). Accents and capitals don't count.</p>
      <div className="space-y-2 mb-3">
        {tokens.map((row, li) => (
          <p key={li} dir="auto" className="text-[16px] leading-loose text-slate-800">
            {row.map(x => {
              const k = `${x.n}-${x.i}`
              if (!x.blank) return <span key={k}>{x.t}</span>
              const ok = checked && right(k, x.t)
              return checked ? (
                <span key={k} className={ok ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                  {ok ? x.t : <>{answers[k] ? <s className="opacity-60 mr-1">{answers[k]}</s> : null}{x.t}</>}
                </span>
              ) : (
                <input key={k} value={answers[k] ?? ''} onChange={e => setAnswers(a => ({ ...a, [k]: e.target.value }))}
                  autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  style={{ width: `${Math.max(3, x.t.length + 1)}ch` }}
                  className="mx-0.5 px-1 border-b-2 border-slate-400 bg-slate-50 text-[16px] focus:border-emerald-600 outline-none" />
              )
            })}
          </p>
        ))}
      </div>
      {!checked ? (
        <button className={primary} onClick={() => setChecked(true)}>Check</button>
      ) : (
        <button className={missedLines.length ? `${btn} bg-rose-600 text-white` : primary}
          onClick={() => onDone({ grade: missedLines.length ? 1 : 3, missedLines })}>
          {missedLines.length ? `${missedLines.length} line${missedLines.length > 1 ? 's' : ''} with misses · continue` : 'All right · continue'}
        </button>
      )}
    </div>
  )
}
