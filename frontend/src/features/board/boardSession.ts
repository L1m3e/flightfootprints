import { readStored, sessionStore, writeStored, type StorageSource } from "@/lib/safeStorage"

const FLIPPED_KEY = "flightfootprints.board.flipped"

/**
 * Whether the board has already flipped its rows in during this browser session. It does
 * that once: watching it on every visit to the home page would soon be three seconds of
 * waiting.
 *
 * Where the browser keeps nothing, the answer is no and the board flips again.
 */
export function hasFlippedThisSession(source: StorageSource = sessionStore): boolean {
  return readStored(source, FLIPPED_KEY) === "1"
}

export function rememberFlipped(source: StorageSource = sessionStore): void {
  writeStored(source, FLIPPED_KEY, "1")
}
