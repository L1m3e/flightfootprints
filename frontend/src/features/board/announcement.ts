import { blankRow, boardRows, REMARK, remarkOf, type BoardLayout, type Remark } from "@/features/board/boardRows"
import { FLIP_TIMING, type FlipPlanOptions } from "@/features/board/flipPlan"
import type { Flight } from "@/features/flights/api"

/**
 * A flight the board makes a point of showing: the form sends the visitor back to the
 * home page with `?new=<id>` after adding a flight and `?updated=<id>` after changing one.
 */
export interface Announcement {
  kind: "new" | "updated"
  id: number
}

const KINDS = ["new", "updated"] as const

/** How long after the rows below it the row of a new flight starts to flip. */
export const NEW_ROW_DELAY_MS = 600

/** Reads the announcement out of the address, or null if it has none or the id is no number. */
export function readAnnouncement(params: URLSearchParams): Announcement | null {
  for (const kind of KINDS) {
    const value = params.get(kind)
    if (value !== null && /^[1-9]\d{0,14}$/.test(value)) return { kind, id: Number(value) }
  }
  return null
}

export function hasAnnouncement(params: URLSearchParams): boolean {
  return KINDS.some((kind) => params.has(kind))
}

/** The same address without the announcement, so that reloading the page does not replay it. */
export function withoutAnnouncement(params: URLSearchParams): URLSearchParams {
  const rest = new URLSearchParams(params)
  for (const kind of KINDS) rest.delete(kind)
  return rest
}

/** The row the flight is on, or -1 if it is not among the flights the board shows. */
export function announcedRow(flights: readonly Flight[], layout: BoardLayout, id: number): number {
  return flights.slice(0, layout.rows).findIndex((flight) => flight.id === id)
}

/** What the remark column says: NEW or UPDATED for the announced flight, the usual for the rest. */
export function remarkWith(announcement: Announcement | null, today: string): (flight: Flight) => Remark {
  return (flight) => {
    if (flight.id !== announcement?.id) return remarkOf(flight, today)
    return announcement.kind === "new" ? REMARK.new : REMARK.updated
  }
}

/**
 * What the board showed before the announced flight: the starting point of the flip.
 *
 * Before a new flight, the board was the list without it. Flipping from there to the list
 * as it is now leaves the rows above the new one alone and turns every row from there
 * down into the row that used to be above it, the way a real board moves its flights
 * down.
 *
 * A changed flight has its own row to itself: the others are as they are, and its row
 * starts out blank and flips in.
 */
export function rowsBefore(
  announcement: Announcement,
  flights: readonly Flight[],
  layout: BoardLayout,
  today: string,
): string[] {
  const usual = remarkWith(null, today)

  if (announcement.kind === "new") {
    return boardRows(
      flights.filter((flight) => flight.id !== announcement.id),
      layout,
      usual,
    )
  }
  const rows = boardRows(flights, layout, usual)
  const row = announcedRow(flights, layout, announcement.id)
  if (row >= 0) rows[row] = blankRow(layout)
  return rows
}

/**
 * The rhythm of the flip that brings an announced flight onto the board.
 *
 * For a new flight the rows below it start first, one after the other, and the new row
 * starts last: it is the one to watch, so it is still flipping when the others are done.
 * A changed flight only moves its own row, at the usual rhythm.
 */
export function announcementTiming(announcement: Announcement, row: number): FlipPlanOptions | undefined {
  if (announcement.kind !== "new") return undefined
  return {
    // The new row is the first one that changes, so the rows below it count from 1.
    rowStartMs: (index, order) => (index === row ? NEW_ROW_DELAY_MS : Math.max(0, order - 1) * FLIP_TIMING.rowStaggerMs),
  }
}
