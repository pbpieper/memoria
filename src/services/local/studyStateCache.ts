/**
 * Per-text notes and Study Guide progress, kept on this device.
 *
 * This is the fast copy every screen reads from. When someone is signed in,
 * SupabaseStudyStateService keeps it in step with their account (mem_skit_state).
 * The keys are the ones the app has always used, so nothing already saved is lost.
 */

const NOTES_PREFIX = 'skit-notes-'
const GUIDE_PREFIX = 'skit-trainer-guide-'
const START_PREFIX = 'skit-study-start-'
const SYNCED_NOTES_PREFIX = 'skit-notes-synced-'
const SAVED_NOTES_PREFIX = 'skit-notes-saved-'

export type GuideProgress = Record<number, boolean>

function read(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

function write(key: string, value: string): void {
  try { localStorage.setItem(key, value) } catch { /* storage full or blocked: not fatal */ }
}

export const studyStateCache = {
  getNotes(skitId: string): string {
    return read(NOTES_PREFIX + skitId) ?? ''
  },
  setNotes(skitId: string, notes: string): void {
    write(NOTES_PREFIX + skitId, notes)
  },

  /** The notes as they were the last time this device and the account agreed (null = never). */
  getSyncedNotes(skitId: string): string | null {
    return read(SYNCED_NOTES_PREFIX + skitId)
  },
  setSyncedNotes(skitId: string, notes: string): void {
    write(SYNCED_NOTES_PREFIX + skitId, notes)
  },

  /** The notes as last saved with the Save button on this device (signed out). null = saved before the button existed. */
  getSavedNotes(skitId: string): string | null {
    return read(SAVED_NOTES_PREFIX + skitId)
  },
  setSavedNotes(skitId: string, notes: string): void {
    write(SAVED_NOTES_PREFIX + skitId, notes)
  },

  getGuide(skitId: string): GuideProgress {
    try {
      const raw = read(GUIDE_PREFIX + skitId)
      const parsed = raw ? JSON.parse(raw) : {}
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  },
  setGuide(skitId: string, guide: GuideProgress): void {
    write(GUIDE_PREFIX + skitId, JSON.stringify(guide))
  },

  getStudyStart(skitId: string): string | null {
    return read(START_PREFIX + skitId)
  },
  setStudyStart(skitId: string, date: string): void {
    write(START_PREFIX + skitId, date)
  },

  /** Every text this device holds notes, guide progress or a start date for. */
  listSkitIds(): string[] {
    const ids = new Set<string>()
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i) ?? ''
        if (key.startsWith(SYNCED_NOTES_PREFIX) || key.startsWith(SAVED_NOTES_PREFIX)) continue
        for (const prefix of [NOTES_PREFIX, GUIDE_PREFIX, START_PREFIX]) {
          if (key.startsWith(prefix)) ids.add(key.slice(prefix.length))
        }
      }
    } catch { /* storage blocked */ }
    return [...ids]
  },
}

/** Fired after the account's copy has been brought onto this device, so screens re-read. */
export const STUDY_STATE_EVENT = 'memoria:study-state'

export function notifyStudyStateChanged(): void {
  window.dispatchEvent(new Event(STUDY_STATE_EVENT))
}
