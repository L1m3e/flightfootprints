/**
 * Where to find the storage. A function, because in some browsers merely reading
 * `window.sessionStorage` throws: with cookies blocked, or in a sandboxed frame.
 */
export type StorageSource = () => Storage

export const sessionStore: StorageSource = () => window.sessionStorage
export const localStore: StorageSource = () => window.localStorage

/** The stored value, or null when there is none or the storage cannot be read. */
export function readStored(source: StorageSource, key: string): string | null {
  try {
    return source().getItem(key)
  } catch {
    return null
  }
}

/**
 * Stores a value if the browser lets it. A full or blocked storage is not an error worth
 * showing: what is kept there are conveniences the page works without.
 *
 * @returns whether the value was stored
 */
export function writeStored(source: StorageSource, key: string, value: string): boolean {
  try {
    source().setItem(key, value)
    return true
  } catch {
    return false
  }
}
