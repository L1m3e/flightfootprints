import { describe, expect, it } from "vitest"

import { clickLevel, createClickScheduler, readSoundPreference, writeSoundPreference } from "@/features/board/flapSound"
import type { StorageSource } from "@/lib/safeStorage"

/** A generator that returns the same numbers on every run. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return state / 4_294_967_296
  }
}

/** The largest number of clicks that start within any stretch of `windowSeconds`. */
function mostWithin(times: number[], windowSeconds: number): number {
  const sorted = [...times].sort((a, b) => a - b)
  let most = 0
  sorted.forEach((start, index) => {
    let count = 0
    for (let next = index; next < sorted.length && sorted[next] < start + windowSeconds; next++) count++
    most = Math.max(most, count)
  })
  return most
}

describe("createClickScheduler", () => {
  it("plays what is asked for, up to the limit", () => {
    expect(createClickScheduler(3, 0.016, () => 0)(1, 5)).toEqual([5])
    expect(createClickScheduler(3, 0.016, () => 0)(2, 5)).toHaveLength(2)
    expect(createClickScheduler(3, 0.016, () => 0)(80, 5)).toHaveLength(3)
  })

  it("plays nothing when nothing is asked for", () => {
    const schedule = createClickScheduler(3, 0.016)
    expect(schedule(0, 0)).toEqual([])
    expect(schedule(-2, 0)).toEqual([])
  })

  it("never plays a click in the past, or more than one window ahead", () => {
    const schedule = createClickScheduler(3, 0.016, seeded(1))
    for (let frame = 0; frame < 200; frame++) {
      const now = frame / 60
      for (const at of schedule(40, now)) {
        expect(at).toBeGreaterThanOrEqual(now)
        expect(at).toBeLessThan(now + 0.016)
      }
    }
  })

  it("keeps the clicks apart", () => {
    const schedule = createClickScheduler(3, 0.016, seeded(2))
    const times = Array.from({ length: 180 }, (_, frame) => schedule(60, frame / 60)).flat()

    for (let index = 1; index < times.length; index++) {
      expect(times[index] - times[index - 1]).toBeGreaterThanOrEqual(0.016 / 3 - 1e-9)
    }
  })

  it("never starts more than three clicks within any 16 ms, at any frame rate", () => {
    for (const framesPerSecond of [30, 60, 120, 240]) {
      for (const seed of [1, 2, 3]) {
        const schedule = createClickScheduler(3, 0.016, seeded(seed))
        // Three seconds of a busy board: 60 flaps start in every frame.
        const times = Array.from({ length: framesPerSecond * 3 }, (_, frame) => schedule(60, frame / framesPerSecond)).flat()

        expect(mostWithin(times, 0.016)).toBeLessThanOrEqual(3)
        // Far from one click for every flap, but still a clatter.
        expect(times.length).toBeLessThanOrEqual(3 * 188)
        expect(times.length).toBeGreaterThan(framesPerSecond)
      }
    }
  })

  it("does not play the clicks at an even pace", () => {
    const schedule = createClickScheduler(3, 0.016, seeded(4))
    const times = Array.from({ length: 60 }, (_, frame) => schedule(60, frame / 60)).flat()
    const gaps = times.slice(1).map((time, index) => Math.round((time - times[index]) * 10_000))

    expect(new Set(gaps).size).toBeGreaterThan(10)
  })

  it("is not held back by a pause", () => {
    const schedule = createClickScheduler(3, 0.016, () => 0)
    schedule(3, 1)
    expect(schedule(1, 9)).toEqual([9])
  })
})

describe("clickLevel", () => {
  it("is silent without flaps", () => {
    expect(clickLevel(0)).toBe(0)
  })

  it("grows with the number of flaps, but more slowly than they do", () => {
    expect(clickLevel(1)).toBeCloseTo(0.5)
    expect(clickLevel(4)).toBeCloseTo(0.6)
    expect(clickLevel(16)).toBeGreaterThan(clickLevel(4))
    expect(clickLevel(16) / clickLevel(1)).toBeLessThan(2)
  })

  it("never goes beyond full volume", () => {
    expect(clickLevel(400)).toBe(1)
    expect(clickLevel(100_000)).toBe(1)
  })
})

describe("the sound preference", () => {
  function memorySource(): StorageSource {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    } as Storage
    return () => storage
  }

  it("is off until the visitor turns the sound on", () => {
    expect(readSoundPreference(memorySource())).toBe(false)
  })

  it("is remembered, on and off", () => {
    const source = memorySource()

    writeSoundPreference(true, source)
    expect(readSoundPreference(source)).toBe(true)

    writeSoundPreference(false, source)
    expect(readSoundPreference(source)).toBe(false)
  })

  it("is off where the browser keeps nothing", () => {
    const blocked: StorageSource = () => {
      throw new DOMException("The operation is insecure.", "SecurityError")
    }
    expect(() => writeSoundPreference(true, blocked)).not.toThrow()
    expect(readSoundPreference(blocked)).toBe(false)
  })
})
