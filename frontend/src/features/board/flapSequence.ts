/**
 * The characters on the drum of one split-flap unit, in the order they are mounted:
 * the blank flap, the letters, the digits and four punctuation marks.
 *
 * A real unit can only turn one way. To get from one character to another it shows every
 * flap in between, and going "back" means going all the way round.
 */
export const FLAP_CHARS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-./:"

/**
 * The drum of a unit that only ever shows numbers, like the modules for times and dates on
 * a real board: the blank flap, the digits and the hyphen. A date on such units flips
 * through digits to its digits, instead of through the whole alphabet first.
 *
 * Every drum starts with the blank flap.
 */
export const DIGIT_FLAPS = " 0123456789-"

/** Where a character sits on a drum; a character the drum does not carry sits where the blank flap is. */
function position(char: string, drum: string): number {
  // Only a single character can be on a flap: "AB" is in the drum's text, but not on the drum.
  return char.length === 1 ? Math.max(0, drum.indexOf(char)) : 0
}

/**
 * What a unit shows for `char`: the character itself, or the blank flap if its drum does
 * not carry it.
 */
export function flapChar(char: string, drum: string = FLAP_CHARS): string {
  return drum[position(char, drum)]
}

/**
 * The flaps a unit shows on its way from `from` to `to`: every character after `from`,
 * in the order of its drum, up to and including `to`. Empty when the unit already shows
 * `to`.
 *
 * A character that is not on the drum counts as the blank flap, on either side.
 *
 *   flapSequence("A", "D")                // ["B", "C", "D"]
 *   flapSequence(":", "A")                // [" ", "A"]: past the end of the drum and round to the start
 *   flapSequence(" ", "2", DIGIT_FLAPS)   // ["0", "1", "2"]
 */
export function flapSequence(from: string, to: string, drum: string = FLAP_CHARS): string[] {
  const start = position(from, drum)
  const end = position(to, drum)
  const flaps = (end - start + drum.length) % drum.length
  return Array.from({ length: flaps }, (_, flap) => drum[(start + flap + 1) % drum.length])
}
