import { describe, expect, it } from "vitest"

import { fitToWidth, toBoardText } from "@/features/board/boardText"
import { FLAP_CHARS } from "@/features/board/flapSequence"

describe("toBoardText", () => {
  it("writes everything in capitals", () => {
    expect(toBoardText("New York")).toBe("NEW YORK")
    expect(toBoardText("hkg")).toBe("HKG")
  })

  it("removes accents", () => {
    expect(toBoardText("Zürich")).toBe("ZURICH")
    expect(toBoardText("São Paulo")).toBe("SAO PAULO")
    expect(toBoardText("Málaga")).toBe("MALAGA")
    expect(toBoardText("Łódź")).toBe("LODZ")
    expect(toBoardText("İstanbul")).toBe("ISTANBUL")
    expect(toBoardText("Diyarbakır")).toBe("DIYARBAKIR")
  })

  it("spells out letters that have no accent to remove", () => {
    expect(toBoardText("København")).toBe("KOBENHAVN")
    expect(toBoardText("Ærø")).toBe("AERO")
    expect(toBoardText("Straße")).toBe("STRASSE")
    expect(toBoardText("Þórshöfn")).toBe("THORSHOFN")
    expect(toBoardText("Ísafjörður")).toBe("ISAFJORDUR")
  })

  it("joins a part in brackets with a hyphen, as boards do", () => {
    expect(toBoardText("Shanghai (Pudong)")).toBe("SHANGHAI-PUDONG")
    expect(toBoardText("Wuhan (Huangpi)")).toBe("WUHAN-HUANGPI")
    expect(toBoardText("Fort Indiantown Gap(Annville)")).toBe("FORT INDIANTOWN GAP-ANNVILLE")
    expect(toBoardText("Gqeberha (Port Elizabeth)")).toBe("GQEBERHA-PORT ELIZABETH")
    expect(toBoardText("上海（浦东）Pudong")).toBe("PUDONG")
    expect(toBoardText("(Pudong) Shanghai")).toBe("PUDONG SHANGHAI")
  })

  it("drops apostrophes and puts a space where other marks were", () => {
    expect(toBoardText("O'Hare")).toBe("OHARE")
    expect(toBoardText("St. John’s")).toBe("ST. JOHNS")
    expect(toBoardText("Newcastle upon Tyne, Tyne and Wear")).toBe("NEWCASTLE UPON TYNE TYNE AND WEAR")
    expect(toBoardText("Paris (Roissy-en-France, Val-d'Oise)")).toBe("PARIS-ROISSY-EN-FRANCE VAL-DOISE")
    expect(toBoardText("Tom & Jerry; \"quoted\"")).toBe("TOM JERRY QUOTED")
  })

  it("keeps the marks the board has flaps for", () => {
    expect(toBoardText("2026-09-19")).toBe("2026-09-19")
    expect(toBoardText("Chicago/Rockford")).toBe("CHICAGO/ROCKFORD")
    expect(toBoardText("12:30")).toBe("12:30")
  })

  it("leaves one space between words and none at the ends", () => {
    expect(toBoardText("  New    York  ")).toBe("NEW YORK")
    expect(toBoardText("A\tB\nC")).toBe("A B C")
  })

  it("is empty for nothing, and for text in a script the board cannot show", () => {
    expect(toBoardText(null)).toBe("")
    expect(toBoardText(undefined)).toBe("")
    expect(toBoardText("")).toBe("")
    expect(toBoardText("上海")).toBe("")
    expect(toBoardText("()")).toBe("")
  })

  it("only ever returns characters the board has flaps for", () => {
    const samples = ["Zürich", "São Paulo", "L'Hôpital-le-Mercier, Saône-et-Loire", "上海 Shanghai", "a_b|c\\d", "¿Qué?", "№ 5 — ½"]
    for (const sample of samples) {
      for (const char of toBoardText(sample)) {
        expect(FLAP_CHARS).toContain(char)
      }
    }
  })

  it("cuts to the width when one is given", () => {
    expect(toBoardText("Shanghai (Pudong)", 16)).toBe("SHANGHAI-PUDONG")
    expect(toBoardText("Shanghai (Pudong)", 12)).toBe("SHANGHAI")
    expect(toBoardText("Saint-Jacques-de-la-Lande, Ille-et-Vilaine", 16)).toBe("SAINT-JACQUES-DE")
  })
})

describe("fitToWidth", () => {
  it("leaves a text that fits alone", () => {
    expect(fitToWidth("NEW YORK", 8)).toBe("NEW YORK")
    expect(fitToWidth("NEW YORK", 16)).toBe("NEW YORK")
    expect(fitToWidth("", 4)).toBe("")
  })

  it("cuts at the end of a word", () => {
    expect(fitToWidth("NEW YORK", 5)).toBe("NEW")
    expect(fitToWidth("NEW YORK", 7)).toBe("NEW")
    expect(fitToWidth("SHANGHAI-PUDONG", 12)).toBe("SHANGHAI")
    expect(fitToWidth("CHICAGO/PROSPECT HEIGHTS", 10)).toBe("CHICAGO")
    expect(fitToWidth("A B", 2)).toBe("A")
  })

  it("keeps a word that ends exactly at the width", () => {
    expect(fitToWidth("SAINT-JACQUES-DE-LA-LANDE", 16)).toBe("SAINT-JACQUES-DE")
    expect(fitToWidth("AB CD", 2)).toBe("AB")
  })

  it("leaves no break hanging at the end", () => {
    expect(fitToWidth("NEW - YORK", 6)).toBe("NEW")
  })

  it("cuts through a word that is longer than the width", () => {
    expect(fitToWidth("THIRUVANANTHAPURAM", 10)).toBe("THIRUVANAN")
    expect(fitToWidth("ALBUQUERQUE CITY", 6)).toBe("ALBUQU")
    expect(fitToWidth("C919-700", 4)).toBe("C919")
  })

  it("never returns more than the width", () => {
    const text = "SAINT-JACQUES-DE-LA-LANDE ILLE-ET-VILAINE"
    for (let width = 1; width <= text.length + 2; width++) {
      expect(fitToWidth(text, width).length).toBeLessThanOrEqual(width)
    }
  })
})
