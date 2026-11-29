import { describe, expect, it } from "vitest"

import { readStored, writeStored, type StorageSource } from "@/lib/safeStorage"

/** A storage that keeps its values in memory, like the browser's. */
function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  }
}

/** Browsers throw this when storage is switched off or full. */
function refuse(): never {
  throw new DOMException("The operation is insecure.", "SecurityError")
}

describe("readStored and writeStored", () => {
  it("store a value and read it back", () => {
    const storage = memoryStorage()
    const source: StorageSource = () => storage

    expect(readStored(source, "key")).toBeNull()
    expect(writeStored(source, "key", "value")).toBe(true)
    expect(readStored(source, "key")).toBe("value")
  })

  it("read nothing when the browser refuses access to the storage", () => {
    expect(readStored(refuse, "key")).toBeNull()
  })

  it("read nothing when reading the value fails", () => {
    const source: StorageSource = () => ({ ...memoryStorage(), getItem: refuse })
    expect(readStored(source, "key")).toBeNull()
  })

  it("report a value that could not be stored, without throwing", () => {
    expect(writeStored(refuse, "key", "value")).toBe(false)

    const full: StorageSource = () => ({ ...memoryStorage(), setItem: refuse })
    expect(writeStored(full, "key", "value")).toBe(false)
  })
})
