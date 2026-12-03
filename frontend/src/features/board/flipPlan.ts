import { FLAP_CHARS, flapChar, flapSequence } from "@/features/board/flapSequence"

/** The rhythm of a flip. Times are in milliseconds. */
export interface FlipTiming {
  /**
   * Counted from the start of the flip, every flap has come to rest by then. A limit for
   * the worst case, not the usual length: it is set so that with the numbers below no
   * unit ever has to hurry to keep it (see FLIP_TIMING).
   */
  budgetMs: number
  /** How long one flap takes to fall. */
  flapMs: number
  /**
   * No two units of a real board run at quite the same speed. Each unit's flaps take up
   * to this fraction longer or shorter than flapMs.
   */
  flapVariation: number
  /** A row starts this long after the row above it. */
  rowStaggerMs: number
  /**
   * Within a row, each unit starts this long after its left neighbour. Counted from the
   * leftmost unit that moves anywhere on the board: a flip that only changes the last
   * column starts at once instead of waiting for a wave to cross the row.
   */
  unitStaggerMs: number
  /** Up to this much is added to a unit's start, so the row does not move like a wave on a screen. */
  jitterMs: number
}

/**
 * The rhythm of the board. The budget follows from the other numbers: the unit that takes
 * longest starts about 1.3 seconds in (the last unit of a new row) and has 40 flaps of at
 * most 78 ms to go through, which is 4.4 seconds. So nothing is ever sped up, and each
 * unit stops when its own flaps are through: the dates first (their drum has digits
 * only), the letters after a second or two, and digits on a full drum, as in a flight
 * number, last, because there they sit behind the whole alphabet.
 *
 * The budget used to be three seconds. That made every unit with digits run fast and
 * come to rest in the same instant, which looked as if the flip had been cut off.
 */
export const FLIP_TIMING: FlipTiming = {
  budgetMs: 4500,
  flapMs: 70,
  flapVariation: 0.12,
  rowStaggerMs: 50,
  unitStaggerMs: 12,
  jitterMs: 30,
}

/** What one unit does during a flip. A unit that already shows its character has no entry. */
export interface UnitFlip {
  row: number
  unit: number
  /** The flaps it shows one after the other. It comes to rest on the last one. */
  chars: string[]
  /** When its first flap starts to fall, counted from the start of the flip. */
  startMs: number
  /** How long each of its flaps takes. */
  flapMs: number
}

export interface FlipPlanOptions {
  timing?: FlipTiming
  /** Returns a number from 0 up to, but not including, 1. Tests pass their own. */
  random?: () => number
  /**
   * When a row starts. `order` counts only the rows that change: 0 for the first of
   * them. The default starts them one stagger apart, from the top.
   */
  rowStartMs?: (row: number, order: number) => number
  /**
   * The drum of each unit of a row, from left to right. A unit that is not listed has the
   * full drum. The units of a date have one with digits only (see boardRows.ts).
   */
  drums?: readonly string[]
}

/**
 * Plans the flip from what the board shows to what it should show: for every unit whose
 * character changes, which flaps it passes through, when it starts and how fast it runs.
 *
 * A unit runs at about the usual speed. Should one not be done within the budget at that
 * speed, it runs as much faster as it takes to finish on time; with the usual timing that
 * does not happen.
 *
 * @param from the rows as they are, one character for every unit
 * @param to the rows as they should be
 */
export function planFlips(from: readonly string[], to: readonly string[], options: FlipPlanOptions = {}): UnitFlip[] {
  const timing = options.timing ?? FLIP_TIMING
  const random = options.random ?? Math.random
  const rowStartMs = options.rowStartMs ?? ((_row: number, order: number) => order * timing.rowStaggerMs)

  // First which units move at all, row by row.
  const moving: UnitFlip[][] = []
  for (let row = 0; row < Math.max(from.length, to.length); row++) {
    const before = from[row] ?? ""
    const after = to[row] ?? ""
    const rowFlips: UnitFlip[] = []

    for (let unit = 0; unit < Math.max(before.length, after.length); unit++) {
      const drum = options.drums?.[unit] ?? FLAP_CHARS
      const chars = flapSequence(flapChar(before[unit] ?? " ", drum), flapChar(after[unit] ?? " ", drum), drum)
      if (chars.length > 0) rowFlips.push({ row, unit, chars, startMs: 0, flapMs: 0 })
    }
    if (rowFlips.length > 0) moving.push(rowFlips)
  }

  // Then when and how fast. The wave from left to right begins at the leftmost unit that
  // moves in any row, so the same column starts together in every row.
  const leftmost = Math.min(...moving.map((rowFlips) => rowFlips[0].unit))

  moving.forEach((rowFlips, order) => {
    const rowStart = Math.max(0, rowStartMs(rowFlips[0].row, order))
    for (const flip of rowFlips) {
      // No unit may start so late that its flaps would have to fall faster than the eye
      // can follow: the second half of the budget is for flipping, not for waiting.
      const start = Math.min(
        rowStart + (flip.unit - leftmost) * timing.unitStaggerMs + random() * timing.jitterMs,
        timing.budgetMs / 2,
      )
      const usual = timing.flapMs * (1 + (random() * 2 - 1) * timing.flapVariation)

      flip.startMs = start
      flip.flapMs = Math.min(usual, (timing.budgetMs - start) / flip.chars.length)
    }
  })
  return moving.flat()
}

/** When the last flap of a plan has come to rest; 0 for a plan in which nothing moves. */
export function planDuration(flips: readonly UnitFlip[]): number {
  return flips.reduce((end, flip) => Math.max(end, flip.startMs + flip.chars.length * flip.flapMs), 0)
}
