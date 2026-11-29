import { describe, expect, it } from "vitest"

import { hasFlippedThisSession, rememberFlipped } from "@/features/board/boardSession"
import type { StorageSource } from "@/lib/safeStorage"

function memorySource(): StorageSource {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  } as Storage
  return () => storage
}

const blocked: StorageSource = () => {
  throw new DOMException("The operation is insecure.", "SecurityError")
}

describe("the session's memory of the board", () => {
  it("starts out as not flipped", () => {
    expect(hasFlippedThisSession(memorySource())).toBe(false)
  })

  it("remembers that the board has flipped", () => {
    const source = memorySource()
    rememberFlipped(source)
    expect(hasFlippedThisSession(source)).toBe(true)
  })

  it("is not shared with another session", () => {
    rememberFlipped(memorySource())
    expect(hasFlippedThisSession(memorySource())).toBe(false)
  })

  it("counts as not flipped where the browser keeps nothing", () => {
    expect(() => rememberFlipped(blocked)).not.toThrow()
    expect(hasFlippedThisSession(blocked)).toBe(false)
  })

  it("counts as not flipped when something else is stored under the name", () => {
    const storage = { getItem: () => "yes", setItem: () => {} } as unknown as Storage
    expect(hasFlippedThisSession(() => storage)).toBe(false)
  })
})
