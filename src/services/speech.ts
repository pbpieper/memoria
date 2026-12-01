/**
 * Read aloud with the browser's own voices (Web Speech API).
 * Works on phones and desktops with no server and no account. Voices differ by device.
 */

export const speechAvailable =
  typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window

/** Rough language guess from the script, so Arabic or French text gets a matching voice. */
export function guessLang(text: string): string | undefined {
  if (/[؀-ۿ]/.test(text)) return 'ar'
  if (/[ñ¿¡]/i.test(text)) return 'es'
  if (/[àâçéèêëîïôûùüÿœ]/i.test(text)) return 'fr'
  return undefined
}

function pickVoice(lang?: string): SpeechSynthesisVoice | undefined {
  if (!lang) return undefined
  return window.speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang))
}

/** Speak text; resolves when it finishes or is stopped. Stops anything already speaking. */
export function speak(text: string, opts: { lang?: string; rate?: number } = {}): Promise<void> {
  if (!speechAvailable) return Promise.reject(new Error('Speech not supported in this browser'))
  const synth = window.speechSynthesis
  synth.cancel()
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text)
    const lang = opts.lang ?? guessLang(text)
    const voice = pickVoice(lang)
    if (voice) u.voice = voice
    if (lang) u.lang = voice?.lang ?? lang
    u.rate = opts.rate ?? 1
    u.onend = () => resolve()
    u.onerror = () => resolve()
    synth.speak(u)
  })
}

export function stopSpeaking(): void {
  if (speechAvailable) window.speechSynthesis.cancel()
}
