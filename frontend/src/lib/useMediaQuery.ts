import { useCallback, useSyncExternalStore } from "react"

/**
 * Whether a CSS media query matches right now, for example "(min-width: 768px)" or
 * "(prefers-reduced-motion: reduce)". The component renders again when the answer changes:
 * the window is resized, or the visitor changes the setting.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", onChange)
      return () => list.removeEventListener("change", onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}
