/**
 * The characters on the drum of one split-flap unit, in the order they are mounted:
 * the blank flap, the letters, the digits and four punctuation marks.
 *
 * A real unit can only turn one way. To get from one character to another it shows every
 * flap in between, and going "back" means going all the way round.
 */
export const FLAP_CHARS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-./:"

const POSITIONS: ReadonlyMap<string, number> = new Map(Array.from(FLAP_CHARS, (char, index) => [char, index]))

/** What a unit shows for `char`: the character itself, or the blank flap if the drum does not carry it. */
export function flapChar(char: string): string {
  return POSITIONS.has(char) ? char : " "
}

/**
 * The flaps a unit shows on its way from `from` to `to`: every character after `from`,
 * in drum order, up to and including `to`. Empty when the unit already shows `to`.
 *
 * A character that is not on the drum counts as the blank flap, on either side.
 *
 *   flapSequence("A", "D")  // ["B", "C", "D"]
 *   flapSequence(":", "A")  // [" ", "A"]: past the end of the drum and round to the start
 */
export function flapSequence(from: string, to: string): string[] {
  const start = POSITIONS.get(from) ?? 0
  const end = POSITIONS.get(to) ?? 0
  const flaps = (end - start + FLAP_CHARS.length) % FLAP_CHARS.length
  return Array.from({ length: flaps }, (_, flap) => FLAP_CHARS[(start + flap + 1) % FLAP_CHARS.length])
}
