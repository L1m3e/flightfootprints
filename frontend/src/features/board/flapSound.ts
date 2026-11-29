import { localStore, readStored, writeStored, type StorageSource } from "@/lib/safeStorage"

/*
 * The clatter of the flaps, made on the spot with Web Audio: each click is a few
 * hundredths of a second of noise that dies away fast, through a filter that gives it a
 * slightly different pitch every time. No audio file is involved.
 *
 * It is off unless the visitor turns it on, and nothing is played before they have
 * clicked or pressed a key on the page: browsers do not allow it, and a page that makes
 * noise unasked would deserve it.
 */

const SOUND_KEY = "flightfootprints.board.sound"

/** A board flips hundreds of units at once. No more than this many clicks start */
const CLICKS_PER_WINDOW = 3
/** within any stretch of this length, about one frame of the screen. More would be a hiss, not a clatter. */
const WINDOW_SECONDS = 0.016
const CLICK_SECONDS = 0.035
const VOLUME = 0.22

/**
 * Decides when clicks are played, so that no more than `limit` of them start within any
 * stretch of `windowSeconds`, however many flaps fall and however often it is asked.
 *
 * Returns a function that is asked for `wanted` clicks at the time `now` (in seconds) and
 * answers with the times at which clicks may start: none, some or all of them, each at
 * least a third of the window (for a limit of three) after the one before, and none
 * further ahead than one window. The gaps are uneven on purpose: clicks at an even pace
 * would be heard as a hum.
 */
export function createClickScheduler(
  limit: number,
  windowSeconds: number,
  random: () => number = Math.random,
): (wanted: number, now: number) => number[] {
  const gap = windowSeconds / limit
  let last = Number.NEGATIVE_INFINITY

  return (wanted, now) => {
    const times: number[] = []
    for (let click = 0; click < Math.min(Math.floor(wanted), limit); click++) {
      const at = Math.max(now, last + gap) + random() * gap * 0.75
      // What does not fit into this window is not played late; it is not played.
      if (at >= now + windowSeconds) break
      times.push(at)
      last = at
    }
    return times
  }
}

/**
 * How loud the clicks of one frame are together, from 0 to 1. Many flaps falling at once
 * are louder than one, but not in proportion: the ear would not believe it.
 */
export function clickLevel(flaps: number): number {
  return flaps <= 0 ? 0 : Math.min(1, 0.4 + 0.1 * Math.sqrt(flaps))
}

/** Whether the visitor turned the sound on, on an earlier visit. Off where nothing is stored. */
export function readSoundPreference(source: StorageSource = localStore): boolean {
  return readStored(source, SOUND_KEY) === "on"
}

export function writeSoundPreference(on: boolean, source: StorageSource = localStore): void {
  writeStored(source, SOUND_KEY, on ? "on" : "off")
}

let enabled = typeof window !== "undefined" && readSoundPreference()
let context: AudioContext | null = null
let noise: AudioBuffer | null = null
let output: GainNode | null = null
const scheduleClicks = createClickScheduler(CLICKS_PER_WINDOW, WINDOW_SECONDS)
const listeners = new Set<() => void>()

/**
 * Gets the audio going. Only ever called from the handler of a click or a key press,
 * which is the one place where browsers allow sound to start.
 */
function unlock(): void {
  if (!enabled) return
  try {
    if (context === null) {
      context = new AudioContext()
      output = context.createGain()
      output.gain.value = VOLUME
      output.connect(context.destination)

      // One click, to be played again and again: noise that has all but died away after
      // a fifth of its length.
      const samples = Math.ceil(context.sampleRate * CLICK_SECONDS)
      noise = context.createBuffer(1, samples, context.sampleRate)
      const data = noise.getChannelData(0)
      for (let index = 0; index < samples; index++) {
        data[index] = (Math.random() * 2 - 1) * Math.exp(-index / (samples * 0.2))
      }
    }
    if (context.state === "suspended") void context.resume()
  } catch {
    // A browser without Web Audio, or one that refuses it: the board flips in silence.
    context = null
  }
}

/** Until the first click or key press on the page there can be no sound; that one starts it. */
function unlockOnFirstGesture(): void {
  const onGesture = () => {
    window.removeEventListener("pointerdown", onGesture, true)
    window.removeEventListener("keydown", onGesture, true)
    unlock()
  }
  window.addEventListener("pointerdown", onGesture, true)
  window.addEventListener("keydown", onGesture, true)
}

/** Plays one click at the given time of the audio clock. */
function playClick(at: number, level: number): void {
  if (!context || !noise || !output) return

  const source = context.createBufferSource()
  source.buffer = noise
  // Played a little faster or slower, and through a filter set a little differently, no
  // two clicks are the same: that is what makes it sound like many small parts.
  source.playbackRate.value = 0.75 + Math.random() * 0.6

  const filter = context.createBiquadFilter()
  filter.type = "bandpass"
  filter.frequency.value = 1600 + Math.random() * 2600
  filter.Q.value = 0.8

  const gain = context.createGain()
  gain.gain.value = level

  source.connect(filter).connect(gain).connect(output)
  source.start(at)
}

// The sound was left on at the last visit: it starts with the first click on this one.
if (enabled) unlockOnFirstGesture()

export const flapSound = {
  /** Whether the visitor has the sound turned on. */
  isEnabled: (): boolean => enabled,

  /**
   * Turns the sound on or off and remembers the choice. To be called from the click on
   * the switch: turning it on starts the audio then and there, and plays a few clicks so
   * the visitor hears what they switched on.
   */
  setEnabled(on: boolean): void {
    enabled = on
    writeSoundPreference(on)
    if (on) {
      unlock()
      if (context) {
        for (const delay of [0, 0.07, 0.13]) playClick(context.currentTime + delay, 0.6)
      }
    } else if (context?.state === "running") {
      void context.suspend()
    }
    for (const listener of listeners) listener()
  },

  /** For React: calls `listener` whenever the sound is turned on or off. */
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  /**
   * The board calls this once per frame with the number of flaps that started to fall.
   * Silent while the sound is off or has not been started by a click yet.
   */
  flaps(count: number): void {
    if (!enabled || context === null || context.state !== "running") return

    const times = scheduleClicks(count, context.currentTime)
    const level = clickLevel(count) / Math.max(1, times.length)
    // Each a little louder or softer than the next.
    for (const at of times) playClick(at, level * (0.6 + Math.random() * 0.4))
  },
}
