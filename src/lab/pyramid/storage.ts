/**
 * Lab only: progress is kept in this browser, per text. Nothing goes to Supabase, so trying
 * things here never touches the app's real progress.
 */
import type { EngineState } from '@/engine/scheduler'

export interface LogEntry {
  at: number
  block: string
  cue: string
  outcome: string
  effect: string
}

export interface LabSave {
  engine: EngineState
  /** Lab clock offset in ms, to try "a week later" without waiting. */
  offset: number
  log: LogEntry[]
}

const key = (textId: string) => `memoria-lab:pyramid:${textId}`

export function loadLab(textId: string): LabSave | null {
  try {
    const raw = localStorage.getItem(key(textId))
    return raw ? (JSON.parse(raw) as LabSave) : null
  } catch {
    return null
  }
}

export function saveLab(textId: string, save: LabSave): void {
  try { localStorage.setItem(key(textId), JSON.stringify(save)) } catch { /* not fatal */ }
}

export function clearLab(textId: string): void {
  try { localStorage.removeItem(key(textId)) } catch { /* not fatal */ }
}
