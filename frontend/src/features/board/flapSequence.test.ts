import { describe, expect, it } from "vitest"

import { FLAP_CHARS, flapChar, flapSequence } from "@/features/board/flapSequence"

describe("FLAP_CHARS", () => {
  it("is the blank flap, the letters, the digits and four marks, each once", () => {
    expect(FLAP_CHARS).toHaveLength(1 + 26 + 10 + 4)
    expect(new Set(FLAP_CHARS).size).toBe(FLAP_CHARS.length)
    expect(FLAP_CHARS[0]).toBe(" ")
    expect(FLAP_CHARS.slice(1, 27)).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ")
    expect(FLAP_CHARS.slice(27, 37)).toBe("0123456789")
    expect(FLAP_CHARS.slice(37)).toBe("-./:")
  })
})

describe("flapChar", () => {
  it("keeps a character the drum carries", () => {
    expect(flapChar("A")).toBe("A")
    expect(flapChar("7")).toBe("7")
    expect(flapChar("-")).toBe("-")
    expect(flapChar(" ")).toBe(" ")
  })

  it("shows the blank flap for anything else", () => {
    expect(flapChar("a")).toBe(" ")
    expect(flapChar("É")).toBe(" ")
    expect(flapChar("海")).toBe(" ")
    expect(flapChar("'")).toBe(" ")
    expect(flapChar("")).toBe(" ")
  })
})

describe("flapSequence", () => {
  it("is empty when the unit already shows the character", () => {
    expect(flapSequence("A", "A")).toEqual([])
    expect(flapSequence(" ", " ")).toEqual([])
    expect(flapSequence(":", ":")).toEqual([])
  })

  it("passes through every flap in between, in drum order", () => {
    expect(flapSequence("A", "D")).toEqual(["B", "C", "D"])
    expect(flapSequence(" ", "A")).toEqual(["A"])
    expect(flapSequence("3", "5")).toEqual(["4", "5"])
  })

  it("goes from the letters on into the digits and the marks", () => {
    expect(flapSequence("Y", "1")).toEqual(["Z", "0", "1"])
    expect(flapSequence("8", ".")).toEqual(["9", "-", "."])
  })

  it("goes past the end of the drum and round to the start", () => {
    expect(flapSequence(":", "A")).toEqual([" ", "A"])
    expect(flapSequence("9", "B")).toEqual(["-", ".", "/", ":", " ", "A", "B"])
    expect(flapSequence("Z", " ")).toEqual([..."0123456789-./:", " "])
  })

  it("goes almost all the way round to reach the character just before", () => {
    const flaps = flapSequence("B", "A")
    expect(flaps).toHaveLength(FLAP_CHARS.length - 1)
    expect(flaps[0]).toBe("C")
    expect(flaps.at(-1)).toBe("A")
    // No flap is shown twice on the way.
    expect(new Set(flaps).size).toBe(flaps.length)
  })

  it("never takes a whole turn or more", () => {
    for (const from of FLAP_CHARS) {
      for (const to of FLAP_CHARS) {
        const flaps = flapSequence(from, to)
        expect(flaps.length).toBeLessThan(FLAP_CHARS.length)
        if (from !== to) expect(flaps.at(-1)).toBe(to)
      }
    }
  })

  it("treats a character that is not on the drum as the blank flap", () => {
    expect(flapSequence("é", "B")).toEqual(flapSequence(" ", "B"))
    expect(flapSequence("a", "B")).toEqual(["A", "B"])
    expect(flapSequence("A", "?")).toEqual(flapSequence("A", " "))
    expect(flapSequence("A", "?").at(-1)).toBe(" ")
    expect(flapSequence("海", "'")).toEqual([])
  })
})
