import { supabase } from '@/services/supabase/client'
import { writeQueue } from '@/services/supabase/writeQueue'
import { LocalStudyStateService } from '@/services/local/LocalStudyStateService'
import {
  studyStateCache,
  notifyStudyStateChanged,
  type GuideProgress,
} from '@/services/local/studyStateCache'

const TABLE = 'mem_skit_state'

interface Row {
  skit_id: string
  notes: string
  guide: Record<string, boolean>
  study_start: string | null
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

function mergeGuide(a: GuideProgress, b: Record<string, boolean>): GuideProgress {
  const merged: GuideProgress = { ...a }
  for (const [step, done] of Object.entries(b)) {
    if (done) merged[Number(step)] = true
  }
  return merged
}

/**
 * Never lose a note. Whichever side changed since the last sync wins;
 * if both changed (or they never synced and differ), keep both texts.
 */
function mergeNotes(local: string, cloud: string, lastSynced: string | null): string {
  if (local === cloud) return local
  if (!local.trim()) return cloud
  if (!cloud.trim()) return local
  if (lastSynced !== null && local === lastSynced) return cloud
  if (lastSynced !== null && cloud === lastSynced) return local
  return `${cloud}\n\n— from another device —\n${local}`
}

function earliest(a: string | null, b: string | null): string | null {
  if (!a) return b
  if (!b) return a
  return a < b ? a : b
}

/**
 * Signed in: screens still read the device copy (instant, works offline),
 * every save also goes to the account, and pull() brings the account's copy
 * onto this device. The first pull also uploads what this device already had.
 */
export class SupabaseStudyStateService extends LocalStudyStateService {
  private noteTimers = new Map<string, number>()

  private upsert(userId: string, skitId: string, fields: Partial<Omit<Row, 'skit_id'>>): void {
    writeQueue.enqueue({
      table: TABLE,
      operation: 'upsert',
      data: { user_id: userId, skit_id: skitId, ...fields, updated_at: new Date().toISOString() },
      match: { user_id: userId, skit_id: skitId },
    })
  }

  private async send(skitId: string, fields: Partial<Omit<Row, 'skit_id'>>): Promise<void> {
    const userId = await currentUserId()
    if (userId) this.upsert(userId, skitId, fields)
  }

  async pull(): Promise<void> {
    const userId = await currentUserId()
    if (!userId) return

    const { data, error } = await supabase
      .from(TABLE)
      .select('skit_id, notes, guide, study_start')
      .eq('user_id', userId)
    if (error) throw error

    const cloud = new Map<string, Row>((data ?? []).map((r: Row) => [r.skit_id, r]))
    const ids = new Set([...cloud.keys(), ...studyStateCache.listSkitIds()])

    for (const skitId of ids) {
      const row = cloud.get(skitId)
      const localNotes = studyStateCache.getNotes(skitId)
      const localGuide = studyStateCache.getGuide(skitId)
      const localStart = studyStateCache.getStudyStart(skitId)

      const notes = mergeNotes(localNotes, row?.notes ?? '', studyStateCache.getSyncedNotes(skitId))
      // A step done on any device counts as done.
      const guide = mergeGuide(localGuide, row?.guide ?? {})
      // The study started on the earliest day either side knows of.
      const studyStart = earliest(localStart, row?.study_start ?? null)

      studyStateCache.setNotes(skitId, notes)
      studyStateCache.setSyncedNotes(skitId, notes)
      studyStateCache.setGuide(skitId, guide)
      if (studyStart) studyStateCache.setStudyStart(skitId, studyStart)

      const changed =
        !row ||
        row.notes !== notes ||
        JSON.stringify(mergeGuide({}, row.guide ?? {})) !== JSON.stringify(guide) ||
        row.study_start !== studyStart
      if (changed && (notes || Object.keys(guide).length || studyStart)) {
        this.upsert(userId, skitId, { notes, guide, study_start: studyStart })
      }
    }

    notifyStudyStateChanged()
  }

  saveNotes(skitId: string, notes: string): void {
    super.saveNotes(skitId, notes)
    // Typing saves on every key: send to the account once typing pauses.
    // The synced marker moves only when the note is actually queued for the account,
    // so closing the tab mid-pause keeps this device's version on the next sync.
    const pending = this.noteTimers.get(skitId)
    if (pending !== undefined) clearTimeout(pending)
    this.noteTimers.set(skitId, window.setTimeout(() => {
      this.noteTimers.delete(skitId)
      studyStateCache.setSyncedNotes(skitId, notes)
      void this.send(skitId, { notes })
    }, 800))
  }

  saveGuide(skitId: string, guide: GuideProgress): void {
    super.saveGuide(skitId, guide)
    void this.send(skitId, { guide })
  }

  saveStudyStart(skitId: string, date: string): void {
    super.saveStudyStart(skitId, date)
    void this.send(skitId, { study_start: date })
  }
}
