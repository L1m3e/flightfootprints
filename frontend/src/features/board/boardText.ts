/**
 * Letters that Unicode does not take apart into a base letter and an accent, so removing
 * accents leaves them as they are. Without this list København would lose its ø and
 * read KBENHAVN. Only capitals: the text is upper-cased first.
 */
const LETTERS_WITHOUT_ACCENT_FORM: Record<string, string> = {
  Æ: "AE",
  Ð: "D",
  Đ: "D",
  Ħ: "H",
  Ł: "L",
  Ø: "O",
  Œ: "OE",
  Þ: "TH",
  ẞ: "SS",
}

/** Where a text may be cut without cutting a word in two. */
const WORD_BREAKS = " -/"

/**
 * The longest start of `text` that fits into `width` characters and ends at the end of a
 * word. A first word that is longer than the width is simply cut off.
 */
export function fitToWidth(text: string, width: number): string {
  if (text.length <= width) return text

  // text[end] is the first character that is left out: a break there means that
  // everything before it is whole words.
  for (let end = width; end > 0; end--) {
    if (WORD_BREAKS.includes(text[end])) {
      return text.slice(0, end).replace(/[ \-/]+$/, "")
    }
  }
  return text.slice(0, width)
}

/**
 * Turns any text into what a split-flap board can show: capital Latin letters, digits,
 * the space and the marks - . / :
 *
 *   Zürich             ZURICH
 *   São Paulo          SAO PAULO
 *   Shanghai (Pudong)  SHANGHAI-PUDONG     as boards write a city with several airports
 *   O'Hare             OHARE
 *
 * Text the board has no flaps for at all (Chinese, for one) comes out empty.
 *
 * @param width if given, a longer result is cut at the end of a word (see fitToWidth)
 */
export function toBoardText(text: string | null | undefined, width?: number): string {
  if (!text) return ""

  const board = text
    .toUpperCase()
    // "Ü" becomes "U" followed by a combining diaeresis, which is then dropped.
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[ÆÐĐĦŁØŒÞẞ]/g, (letter) => LETTERS_WITHOUT_ACCENT_FORM[letter])
    // "SHANGHAI (PUDONG)" and "GAP(ANNVILLE)": the bracket becomes a hyphen that joins
    // the two parts; the closing one only ends a word.
    .replace(/\s*[(（]\s*/g, "-")
    .replace(/[)）]/g, " ")
    // An apostrophe sits inside a word, so nothing takes its place.
    .replace(/['‘’`´]/g, "")
    .replace(/[^ A-Z0-9\-./:]/g, " ")
    .replace(/ +/g, " ")
    // A bracket at the very start or end would otherwise leave a hyphen hanging.
    .replace(/^[ -]+|[ -]+$/g, "")

  return width === undefined ? board : fitToWidth(board, width)
}
