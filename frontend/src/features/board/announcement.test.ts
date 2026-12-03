import { describe, expect, it } from "vitest"

import {
  announcedRow,
  announcementTiming,
  hasAnnouncement,
  NEW_ROW_DELAY_MS,
  readAnnouncement,
  remarkWith,
  rowsBefore,
  withoutAnnouncement,
  type Announcement,
} from "@/features/board/announcement"
import { blankRow, boardRows, columnRange, DESKTOP_BOARD, MOBILE_BOARD } from "@/features/board/boardRows"
import { FLIP_TIMING, planFlips } from "@/features/board/flipPlan"
import type { Flight } from "@/features/flights/api"

const TODAY = "2026-11-29"

/** Flight number `id`, flown `id` days before the first of October: a higher id is an older flight. */
function flight(id: number, overrides: Partial<Flight> = {}): Flight {
  const airport = (iata: string, city: string) => ({ iata, name: iata, city, cityZh: null, country: "XX", lat: 0, lon: 0 })
  return {
    id,
    flightDate: `2026-09-${String(30 - id).padStart(2, "0")}`,
    flightNo: `CX${100 + id}`,
    airline: { iata: "CX", name: "Cathay Pacific", nameZh: null },
    from: airport("HKG", "Hong Kong"),
    to: airport("JFK", "New York"),
    aircraft: "A359",
    seat: `${id}A`,
    cabin: null,
    distanceKm: 1000,
    notes: null,
    ...overrides,
  }
}

/** Twelve flights, newest first, as the API returns them. */
const FLIGHTS = Array.from({ length: 12 }, (_, index) => flight(index + 1))

const remark = (row: string) => row.slice(...columnRange(DESKTOP_BOARD, "remark")!).trim()

describe("readAnnouncement", () => {
  const read = (search: string) => readAnnouncement(new URLSearchParams(search))

  it("reads a new or a changed flight from the address", () => {
    expect(read("?new=12")).toEqual({ kind: "new", id: 12 })
    expect(read("?updated=7")).toEqual({ kind: "updated", id: 7 })
    expect(read("?flight=3&new=12")).toEqual({ kind: "new", id: 12 })
  })

  it("is nothing for an address without one", () => {
    expect(read("")).toBeNull()
    expect(read("?flight=3")).toBeNull()
  })

  it("is nothing when the id is not the number of a flight", () => {
    for (const search of ["?new=", "?new=abc", "?new=0", "?new=-4", "?new=1.5", "?new=12abc", "?new=1e3", "?new=99999999999999999999"]) {
      expect(read(search)).toBeNull()
    }
  })
})

describe("withoutAnnouncement", () => {
  it("takes the announcement out of the address and leaves the rest", () => {
    const params = new URLSearchParams("?new=12&flight=3&updated=4")

    expect(hasAnnouncement(params)).toBe(true)
    expect(withoutAnnouncement(params).toString()).toBe("flight=3")
    expect(hasAnnouncement(withoutAnnouncement(params))).toBe(false)
    // The address it was given is left as it was.
    expect(params.get("new")).toBe("12")
  })
})

describe("announcedRow", () => {
  it("is the row of the flight on the board", () => {
    expect(announcedRow(FLIGHTS, DESKTOP_BOARD, 1)).toBe(0)
    expect(announcedRow(FLIGHTS, DESKTOP_BOARD, 8)).toBe(7)
    expect(announcedRow(FLIGHTS, MOBILE_BOARD, 5)).toBe(4)
  })

  it("is -1 for a flight that is too old to be on the board, or not in the list", () => {
    expect(announcedRow(FLIGHTS, DESKTOP_BOARD, 9)).toBe(-1)
    expect(announcedRow(FLIGHTS, MOBILE_BOARD, 6)).toBe(-1)
    expect(announcedRow(FLIGHTS, DESKTOP_BOARD, 999)).toBe(-1)
    expect(announcedRow([], DESKTOP_BOARD, 1)).toBe(-1)
  })
})

describe("remarkWith", () => {
  it("says NEW or UPDATED for the announced flight and the usual for the others", () => {
    expect(remarkWith({ kind: "new", id: 3 }, TODAY)(flight(3))).toBe("NEW")
    expect(remarkWith({ kind: "updated", id: 3 }, TODAY)(flight(3))).toBe("UPDATED")
    expect(remarkWith({ kind: "new", id: 3 }, TODAY)(flight(4))).toBe("ARRIVED")
    expect(remarkWith(null, TODAY)(flight(3))).toBe("ARRIVED")
    expect(remarkWith(null, TODAY)(flight(3, { flightDate: "2027-01-01" }))).toBe("PLANNED")
  })
})

describe("a new flight", () => {
  const added: Announcement = { kind: "new", id: 4 }
  const row = announcedRow(FLIGHTS, DESKTOP_BOARD, added.id)
  const before = rowsBefore(added, FLIGHTS, DESKTOP_BOARD, TODAY)
  const after = boardRows(FLIGHTS, DESKTOP_BOARD, remarkWith(added, TODAY))

  it("starts from the board as it was without the flight", () => {
    const others = FLIGHTS.filter((each) => each.id !== added.id)
    expect(before).toEqual(boardRows(others, DESKTOP_BOARD, remarkWith(null, TODAY)))
    expect(before).toHaveLength(8)
  })

  it("leaves the rows above it alone", () => {
    expect(row).toBe(3)
    expect(after.slice(0, row)).toEqual(before.slice(0, row))

    const moving = new Set(planFlips(before, after).map((flip) => flip.row))
    expect([...moving].sort()).toEqual([3, 4, 5, 6, 7])
  })

  it("turns every row below it into the row that was above", () => {
    for (let below = row + 1; below < DESKTOP_BOARD.rows; below++) {
      expect(after[below]).toBe(before[below - 1])
    }
  })

  it("is marked NEW, and nothing else is", () => {
    expect(after.map(remark)).toEqual(["ARRIVED", "ARRIVED", "ARRIVED", "NEW", "ARRIVED", "ARRIVED", "ARRIVED", "ARRIVED"])
    expect(before.map(remark)).toEqual(Array.from({ length: 8 }, () => "ARRIVED"))
  })

  it("starts to flip after the rows below it have started", () => {
    const flips = planFlips(before, after, {
      ...announcementTiming(added, row),
      timing: { ...FLIP_TIMING, jitterMs: 0, flapVariation: 0 },
    })
    const firstStart = (index: number) => Math.min(...flips.filter((flip) => flip.row === index).map((flip) => flip.startMs))

    expect(firstStart(4)).toBe(0)
    expect(firstStart(5) - firstStart(4)).toBeCloseTo(FLIP_TIMING.rowStaggerMs)
    for (const below of [4, 5, 6, 7]) {
      expect(firstStart(row)).toBeGreaterThan(firstStart(below))
    }
    expect(firstStart(row)).toBeGreaterThanOrEqual(NEW_ROW_DELAY_MS)
  })

  it("is on the board in time all the same, without any unit having to hurry", () => {
    for (const layout of [DESKTOP_BOARD, MOBILE_BOARD]) {
      for (const id of [1, 3, 5]) {
        const announcement: Announcement = { kind: "new", id }
        const flips = planFlips(
          rowsBefore(announcement, FLIGHTS, layout, TODAY),
          boardRows(FLIGHTS, layout, remarkWith(announcement, TODAY)),
          announcementTiming(announcement, announcedRow(FLIGHTS, layout, id)),
        )
        expect(flips.length).toBeGreaterThan(0)
        for (const flip of flips) {
          expect(flip.startMs + flip.chars.length * flip.flapMs).toBeLessThanOrEqual(FLIP_TIMING.budgetMs + 1e-6)
          expect(flip.flapMs).toBeGreaterThanOrEqual(FLIP_TIMING.flapMs * (1 - FLIP_TIMING.flapVariation) - 1e-9)
        }
      }
    }
  })

  it("at the top of the list moves every row", () => {
    const first: Announcement = { kind: "new", id: 1 }
    const from = rowsBefore(first, FLIGHTS, DESKTOP_BOARD, TODAY)
    const to = boardRows(FLIGHTS, DESKTOP_BOARD, remarkWith(first, TODAY))

    expect(new Set(planFlips(from, to).map((flip) => flip.row)).size).toBe(8)
    expect(to[1]).toBe(from[0])
  })

  it("that is the only flight flips in on an empty board", () => {
    const only = [flight(1)]
    const from = rowsBefore({ kind: "new", id: 1 }, only, DESKTOP_BOARD, TODAY)

    expect(from).toEqual(Array.from({ length: 8 }, () => blankRow(DESKTOP_BOARD)))
  })
})

describe("a changed flight", () => {
  const changed: Announcement = { kind: "updated", id: 2 }
  const before = rowsBefore(changed, FLIGHTS, DESKTOP_BOARD, TODAY)
  const after = boardRows(FLIGHTS, DESKTOP_BOARD, remarkWith(changed, TODAY))

  it("flips in on its own row, which starts out blank", () => {
    expect(before[1]).toBe(blankRow(DESKTOP_BOARD))
    expect(new Set(planFlips(before, after).map((flip) => flip.row))).toEqual(new Set([1]))
  })

  it("leaves every other row as it is", () => {
    expect(before.filter((_, index) => index !== 1)).toEqual(after.filter((_, index) => index !== 1))
  })

  it("is marked UPDATED", () => {
    expect(remark(after[1])).toBe("UPDATED")
  })

  it("flips at the usual rhythm", () => {
    expect(announcementTiming(changed, 1)).toBeUndefined()
  })

  it("changes nothing when it is not on the board", () => {
    const old: Announcement = { kind: "updated", id: 11 }
    expect(rowsBefore(old, FLIGHTS, DESKTOP_BOARD, TODAY)).toEqual(boardRows(FLIGHTS, DESKTOP_BOARD, remarkWith(null, TODAY)))
  })
})
