import type { IStudyStateService } from '@/services/types'
import { studyStateCache, type GuideProgress } from '@/services/local/studyStateCache'

const today = () => new Date().toISOString().split('T')[0]

/** Notes and Study Guide progress on this device only (signed out). */
export class LocalStudyStateService implements IStudyStateService {
  readonly syncsToAccount: boolean = false

  async pull(): Promise<void> {
    // Nothing to fetch: the device copy is the only copy.
  }

  getNotes(skitId: string): string {
    return studyStateCache.getNotes(skitId)
  }

  saveNotesDraft(skitId: string, notes: string): void {
    studyStateCache.setNotes(skitId, notes)
  }

  saveNotes(skitId: string, notes: string): void {
    studyStateCache.setNotes(skitId, notes)
    studyStateCache.setSavedNotes(skitId, notes)
  }

  getSavedNotes(skitId: string): string {
    return studyStateCache.getSavedNotes(skitId) ?? studyStateCache.getNotes(skitId)
  }

  getGuide(skitId: string): GuideProgress {
    return studyStateCache.getGuide(skitId)
  }

  saveGuide(skitId: string, guide: GuideProgress): void {
    studyStateCache.setGuide(skitId, guide)
  }

  getStudyStart(skitId: string): string {
    const existing = studyStateCache.getStudyStart(skitId)
    if (existing) return existing
    const start = today()
    this.saveStudyStart(skitId, start)
    return start
  }

  saveStudyStart(skitId: string, date: string): void {
    studyStateCache.setStudyStart(skitId, date)
  }
}
