import { useEffect, useState } from 'react'
import { STUDY_STATE_EVENT } from '@/services/local/studyStateCache'

/**
 * A number that changes whenever the account's notes / Study Guide progress
 * arrive on this device. Use it as a dependency so a screen re-reads them.
 */
export function useStudyStateVersion(): number {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion(v => v + 1)
    window.addEventListener(STUDY_STATE_EVENT, bump)
    return () => window.removeEventListener(STUDY_STATE_EVENT, bump)
  }, [])
  return version
}
