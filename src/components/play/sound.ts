'use client'

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  const audio = new Ctx()
  return audio
}

let shared: AudioContext | null = null

/** A short generated tone. Call this from a click, and only when sound is on. */
export function playTone(enabled: boolean, frequency: number): void {
  if (!enabled) return
  try {
    if (!shared) shared = context()
    if (!shared) return
    if (shared.state === 'suspended') void shared.resume()
    const oscillator = shared.createOscillator()
    const gain = shared.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.value = 0.045
    oscillator.connect(gain)
    gain.connect(shared.destination)
    oscillator.start()
    oscillator.stop(shared.currentTime + 0.07)
  } catch {
    shared = null
  }
}
