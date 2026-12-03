import { describe, expect, it } from "vitest"

import { blankRow, DESKTOP_BOARD, MOBILE_BOARD } from "@/features/board/boardRows"
import { DIGIT_FLAPS, FLAP_CHARS, flapSequence } from "@/features/board/flapSequence"
import { FLIP_TIMING, planDuration, planFlips, type FlipTiming } from "@/features/board/flipPlan"

/** A generator that returns the same numbers on every run, so a failing test fails every time. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return state / 4_294_967_296
  }
}

const NO_CHANCE: FlipTiming = { ...FLIP_TIMING, jitterMs: 0, flapVariation: 0 }

describe("planFlips", () => {
  it("plans nothing when the board already shows the text", () => {
    expect(planFlips(["HKG-JFK", "PVG-HKG"], ["HKG-JFK", "PVG-HKG"])).toEqual([])
    expect(planFlips([], [])).toEqual([])
  })

  it("only moves the units whose character changes", () => {
    const flips = planFlips(["62A", "48A"], ["61A", "48C"], { random: seeded(1) })

    expect(flips.map((flip) => [flip.row, flip.unit])).toEqual([
      [0, 1],
      [1, 2],
    ])
  })

  it("takes each unit through every flap on the way", () => {
    const flips = planFlips(["X9 "], ["B A"], { random: seeded(2) })

    expect(flips.map((flip) => flip.chars)).toEqual([flapSequence("X", "B"), flapSequence("9", " "), flapSequence(" ", "A")])
    expect(flips[0].chars.at(-1)).toBe("B")
    expect(flips[0].chars.slice(0, 3)).toEqual(["Y", "Z", "0"])
  })

  it("treats a missing row or unit as blank", () => {
    expect(planFlips([], ["AB"], { timing: NO_CHANCE }).map((flip) => flip.chars)).toEqual([["A"], ["A", "B"]])
    expect(planFlips(["AB"], ["A"], { timing: NO_CHANCE }).map((flip) => [flip.unit, flip.chars.at(-1)])).toEqual([
      [1, " "],
    ])
  })

  it("shows a character the board has no flap for as a blank", () => {
    expect(planFlips(["é"], ["A"], { timing: NO_CHANCE }).map((flip) => flip.chars)).toEqual([["A"]])
    expect(planFlips(["A"], ["海"], { timing: NO_CHANCE })[0].chars.at(-1)).toBe(" ")
  })

  it("starts the units of a row from left to right", () => {
    const [first, second, third] = planFlips(["   "], ["ABC"], { timing: NO_CHANCE })

    expect(first.startMs).toBe(0)
    expect(second.startMs).toBe(NO_CHANCE.unitStaggerMs)
    expect(third.startMs).toBe(2 * NO_CHANCE.unitStaggerMs)
  })

  it("starts at once when only units further right move", () => {
    // A remark that changes at the end of the row does not wait for a wave to cross it.
    const [only] = planFlips(["AAAAA"], ["AAAAB"], { timing: NO_CHANCE })
    expect(only.startMs).toBe(0)
  })

  it("keeps the distance between units when the ones between them do not move", () => {
    const [first, second] = planFlips(["AAAAA"], ["ABAAB"], { timing: NO_CHANCE })
    expect(first.startMs).toBe(0)
    expect(second.startMs).toBe(3 * NO_CHANCE.unitStaggerMs)
  })

  it("starts the same column together in every row", () => {
    // The wave begins at the leftmost unit that moves anywhere, not in each row for itself.
    const flips = planFlips(["AAAA", "AAAA"], ["AAAB", "ABAA"], { timing: { ...NO_CHANCE, rowStaggerMs: 0 } })
    expect(flips.map((flip) => [flip.row, flip.unit, flip.startMs])).toEqual([
      [0, 3, 2 * NO_CHANCE.unitStaggerMs],
      [1, 1, 0],
    ])
  })

  it("starts the rows that change one after the other, from the top", () => {
    const flips = planFlips(["A", "A", "A", "A"], ["B", "A", "B", "B"], { timing: NO_CHANCE })

    // The row that stays as it is does not hold up the ones below it.
    expect(flips.map((flip) => [flip.row, flip.startMs])).toEqual([
      [0, 0],
      [2, NO_CHANCE.rowStaggerMs],
      [3, 2 * NO_CHANCE.rowStaggerMs],
    ])
  })

  it("lets the caller say when each row starts", () => {
    const flips = planFlips(["A", "A", "A"], ["B", "B", "B"], {
      timing: NO_CHANCE,
      rowStartMs: (row, order) => (row === 0 ? 600 : (order - 1) * 50),
    })

    expect(flips.map((flip) => flip.startMs)).toEqual([600, 0, 50])
  })

  it("adds a little chance to the start and to the speed of each unit", () => {
    const flips = planFlips([blankRow(DESKTOP_BOARD)], ["B".repeat(blankRow(DESKTOP_BOARD).length)], { random: seeded(3) })

    const lateness = flips.map((flip) => flip.startMs - flip.unit * FLIP_TIMING.unitStaggerMs)
    for (const late of lateness) {
      expect(late).toBeGreaterThanOrEqual(0)
      expect(late).toBeLessThan(FLIP_TIMING.jitterMs)
    }
    expect(new Set(lateness.map((late) => Math.round(late))).size).toBeGreaterThan(5)

    for (const flip of flips) {
      expect(flip.flapMs).toBeGreaterThanOrEqual(60)
      expect(flip.flapMs).toBeLessThanOrEqual(80)
    }
    expect(new Set(flips.map((flip) => Math.round(flip.flapMs))).size).toBeGreaterThan(5)
  })

  it("is the same plan for the same random numbers", () => {
    const from = [blankRow(MOBILE_BOARD)]
    const to = ["CX844 NEW YORK    2026-09-19"]
    expect(planFlips(from, to, { random: seeded(4) })).toEqual(planFlips(from, to, { random: seeded(4) }))
  })

  it("runs a unit faster when it would not be done in time otherwise", () => {
    // From A all the way round to the blank is 40 flaps: 2.8 seconds at the usual speed.
    const [early, late] = planFlips(["A", "A"], [" ", " "], {
      timing: NO_CHANCE,
      rowStartMs: (row) => row * 2000,
    })

    expect(early.chars).toHaveLength(40)
    expect(early.flapMs).toBe(NO_CHANCE.flapMs)
    expect(late.flapMs).toBe((NO_CHANCE.budgetMs - 2000) / 40)
    expect(late.flapMs).toBeLessThan(NO_CHANCE.flapMs)
  })

  it("never lets a unit wait through more than half of the budget", () => {
    const [flip] = planFlips(["A"], ["B"], { timing: NO_CHANCE, rowStartMs: () => 10_000 })

    expect(flip.startMs).toBe(NO_CHANCE.budgetMs / 2)
    expect(flip.startMs + flip.flapMs).toBeLessThanOrEqual(NO_CHANCE.budgetMs)
  })

  describe("with the usual timing", () => {
    /** The slowest a unit's flaps are allowed to be picked: the usual speed less its variation. */
    const fastestUsual = FLIP_TIMING.flapMs * (1 - FLIP_TIMING.flapVariation)

    /** Boards that keep every unit busy: each character of the drum as a start and as a target. */
    function busyBoards(layout: typeof DESKTOP_BOARD): Array<[from: string[], to: string[]]> {
      const blank = Array.from({ length: layout.rows }, () => blankRow(layout))
      const all = (shift: number) =>
        blank.map((row, index) =>
          Array.from(row, (_, unit) => FLAP_CHARS[(unit * 7 + index * 3 + shift) % FLAP_CHARS.length]).join(""),
        )
      return [
        [blank, all(0)],
        [all(0), blank],
        [all(0), all(40)],
        // Every unit one character back: 40 flaps each, the longest there is.
        [all(5), all(4)],
      ]
    }

    it("has the whole board at rest within four and a half seconds, whatever it shows", () => {
      expect(FLIP_TIMING.budgetMs).toBe(4500)

      for (const layout of [DESKTOP_BOARD, MOBILE_BOARD]) {
        for (const [from, to] of busyBoards(layout)) {
          for (const seed of [1, 2, 3, 4, 5]) {
            const flips = planFlips(from, to, { random: seeded(seed) })
            expect(flips.length).toBeGreaterThan(0)
            expect(planDuration(flips)).toBeLessThanOrEqual(FLIP_TIMING.budgetMs + 1e-6)
            for (const flip of flips) expect(flip.startMs).toBeGreaterThanOrEqual(0)
          }
        }
      }
    })

    it("never makes a unit hurry: each one runs at its usual speed to the end", () => {
      // What made the board look cut off: units sped up to meet the limit all landed in
      // the same instant. With room to spare, each stops when its own flaps are through.
      for (const layout of [DESKTOP_BOARD, MOBILE_BOARD]) {
        for (const [from, to] of busyBoards(layout)) {
          for (const seed of [1, 2, 3, 4, 5]) {
            for (const flip of planFlips(from, to, { random: seeded(seed) })) {
              expect(flip.flapMs).toBeGreaterThanOrEqual(fastestUsual - 1e-9)
              expect(flip.flapMs).toBeLessThanOrEqual(80)
            }
          }
        }
      }
    })

    it("still does not when a new row starts late", () => {
      const [from, to] = busyBoards(DESKTOP_BOARD)[3]
      const flips = planFlips(from, to, {
        random: seeded(6),
        rowStartMs: (row, order) => (row === 0 ? 600 : (order - 1) * 50),
      })

      expect(planDuration(flips)).toBeLessThanOrEqual(FLIP_TIMING.budgetMs + 1e-6)
      for (const flip of flips) expect(flip.flapMs).toBeGreaterThanOrEqual(fastestUsual - 1e-9)
    })

    it("lets units with digits stop one after the other, not all at once", () => {
      // Digits on a full drum (a flight number, a seat) sit behind the alphabet: each unit
      // goes through all the letters and then as far into the digits as its own digit is.
      const flips = planFlips(["     "], ["01359"], { timing: NO_CHANCE })
      const landing = flips.map((flip) => Math.round(flip.startMs + flip.chars.length * flip.flapMs))

      expect(new Set(landing).size).toBe(5)
      expect(Math.max(...landing) - Math.min(...landing)).toBeGreaterThan(500)
    })
  })

  describe("with a drum for each unit", () => {
    const date = "2026-09-19"
    const digits = Array.from(date, () => DIGIT_FLAPS)

    it("takes a date through digits only", () => {
      const flips = planFlips([" ".repeat(date.length)], [date], { timing: NO_CHANCE, drums: digits })

      expect(flips.map((flip) => flip.chars.length)).toEqual([3, 1, 3, 7, 11, 1, 10, 11, 2, 10])
      for (const flip of flips) {
        for (const char of flip.chars) expect(DIGIT_FLAPS).toContain(char)
      }
      expect(flips[0].chars).toEqual(["0", "1", "2"])
    })

    it("has the date there long before a unit on the full drum would reach a digit", () => {
      const onDigits = planDuration(planFlips([" ".repeat(date.length)], [date], { timing: NO_CHANCE, drums: digits }))
      const onFullDrum = planDuration(planFlips([" ".repeat(date.length)], [date], { timing: NO_CHANCE }))

      // Eleven flaps at most, against 37 for the hyphen behind the alphabet and the digits.
      expect(onDigits).toBeLessThan(1000)
      expect(onFullDrum).toBeGreaterThan(2500)
    })

    it("changes one date into another without leaving the digits", () => {
      const flips = planFlips(["2026-09-19"], ["2026-11-20"], { timing: NO_CHANCE, drums: digits })

      // 0 to 1, 9 to 1, 1 to 2 and 9 to 0: the two that go down pass the hyphen and the blank flap.
      expect(flips.map((flip) => flip.chars.join(""))).toEqual(["1", "- 01", "2", "- 0"])
    })

    it("uses the full drum for a unit that has none of its own", () => {
      const flips = planFlips(["  "], ["2A"], { timing: NO_CHANCE, drums: [DIGIT_FLAPS] })

      expect(flips[0].chars).toEqual(["0", "1", "2"])
      expect(flips[1].chars).toEqual(["A"])
    })

    it("shows a character the unit's drum does not carry as a blank", () => {
      // A letter where a number module stands: there is no flap for it.
      expect(planFlips(["5"], ["X"], { timing: NO_CHANCE, drums: [DIGIT_FLAPS] })[0].chars.at(-1)).toBe(" ")
      expect(planFlips([" "], ["X"], { timing: NO_CHANCE, drums: [DIGIT_FLAPS] })).toEqual([])
    })
  })
})

describe("planDuration", () => {
  it("is when the last flap has come to rest", () => {
    expect(planDuration([])).toBe(0)
    expect(
      planDuration([
        { row: 0, unit: 0, chars: ["A", "B"], startMs: 100, flapMs: 70 },
        { row: 0, unit: 1, chars: ["A"], startMs: 500, flapMs: 60 },
      ]),
    ).toBe(560)
  })
})
