import { describe, expect, it } from "vitest"

import {
  blankRow,
  boardRow,
  boardRows,
  columnRange,
  DESKTOP_BOARD,
  destinationText,
  drumsOf,
  flapCount,
  MOBILE_BOARD,
  REMARK,
  remarkOf,
  splitFlightNo,
} from "@/features/board/boardRows"
import { DIGIT_FLAPS, FLAP_CHARS } from "@/features/board/flapSequence"
import type { Airport, Flight } from "@/features/flights/api"

/** An airport in a country ("XX") in which no city is known to have several airports. */
function airport(iata: string, city: string | null, country = "XX"): Airport {
  return { iata, name: `${iata} Airport`, city, cityZh: null, country, lat: 0, lon: 0 }
}

const HKG = airport("HKG", "Hong Kong", "HK")
const JFK = airport("JFK", "New York", "US")
const PVG = airport("PVG", "Shanghai (Pudong)", "CN")
const DLC = airport("DLC", "Dalian (Ganjingzi)", "CN")

function flight(overrides: Partial<Flight> = {}): Flight {
  return {
    id: 1,
    flightDate: "2026-09-19",
    flightNo: "CX844",
    airline: { iata: "CX", name: "Cathay Pacific", nameZh: "国泰航空" },
    from: HKG,
    to: JFK,
    aircraft: "Airbus A350-900",
    seat: "62A",
    cabin: "ECONOMY",
    distanceKm: 12_990,
    notes: null,
    ...overrides,
  }
}

/** Cuts a row back into its columns, so a test can name the one it is about. */
function columns(row: string, layout = DESKTOP_BOARD): Record<string, string> {
  return Object.fromEntries(
    layout.columns.map((column) => {
      const [start, end] = columnRange(layout, column.id)!
      return [column.id, row.slice(start, end)]
    }),
  )
}

describe("the layouts", () => {
  it("have 50 flaps to a row on a wide screen and 28 on a phone", () => {
    expect(flapCount(DESKTOP_BOARD)).toBe(50)
    expect(flapCount(MOBILE_BOARD)).toBe(28)
  })

  it("show eight flights on a wide screen and five on a phone", () => {
    expect(DESKTOP_BOARD.rows).toBe(8)
    expect(MOBILE_BOARD.rows).toBe(5)
  })

  it("show flight, destination and date on a phone", () => {
    expect(MOBILE_BOARD.columns.map((column) => column.id)).toEqual(["flight", "destination", "date"])
  })

  it("have room for every remark", () => {
    const [start, end] = columnRange(DESKTOP_BOARD, "remark")!
    for (const remark of Object.values(REMARK)) {
      expect(remark.length).toBeLessThanOrEqual(end - start)
    }
  })
})

describe("drumsOf", () => {
  it("gives the units of the date a drum with digits only, and every other unit the full one", () => {
    for (const layout of [DESKTOP_BOARD, MOBILE_BOARD]) {
      const drums = drumsOf(layout)
      const [start, end] = columnRange(layout, "date")!

      expect(drums).toHaveLength(flapCount(layout))
      drums.forEach((drum, unit) => {
        expect(drum).toBe(unit >= start && unit < end ? DIGIT_FLAPS : FLAP_CHARS)
      })
    }
  })

  it("has a flap for every character a row can put on a unit", () => {
    const drums = drumsOf(DESKTOP_BOARD)
    const row = boardRow(flight({ flightDate: "2027-12-31" }), DESKTOP_BOARD, REMARK.updated)

    Array.from(row).forEach((char, unit) => expect(drums[unit]).toContain(char))
  })
})

describe("columnRange", () => {
  it("says where a column's flaps are in the row", () => {
    expect(columnRange(DESKTOP_BOARD, "flight")).toEqual([0, 6])
    expect(columnRange(DESKTOP_BOARD, "route")).toEqual([6, 13])
    expect(columnRange(DESKTOP_BOARD, "destination")).toEqual([13, 25])
    expect(columnRange(DESKTOP_BOARD, "date")).toEqual([25, 35])
    expect(columnRange(DESKTOP_BOARD, "remark")).toEqual([43, 50])
    expect(columnRange(MOBILE_BOARD, "date")).toEqual([18, 28])
  })

  it("is null for a column the layout does not show", () => {
    expect(columnRange(MOBILE_BOARD, "remark")).toBeNull()
  })
})

describe("splitFlightNo", () => {
  it("separates the airline's code from the number", () => {
    expect(splitFlightNo("CX844", "CX")).toEqual(["CX", "844"])
    expect(splitFlightNo("MU2533", "MU")).toEqual(["MU", "2533"])
    expect(splitFlightNo("3U8888", "3U")).toEqual(["3U", "8888"])
  })

  it("reads the number by its shape when it does not start with the airline's code", () => {
    // Sold by one airline, flown under the number of another.
    expect(splitFlightNo("FM9218", "MU")).toEqual(["FM", "9218"])
    expect(splitFlightNo("U21234", null)).toEqual(["U2", "1234"])
    expect(splitFlightNo("B6123", null)).toEqual(["B6", "123"])
    expect(splitFlightNo("CA123A", null)).toEqual(["CA", "123A"])
    expect(splitFlightNo("CCA1234", null)).toEqual(["CCA", "1234"])
  })

  it("shows the airline's code alone for a flight without a number", () => {
    expect(splitFlightNo(null, "CX")).toEqual(["CX", ""])
    expect(splitFlightNo(null, null)).toEqual(["", ""])
  })

  it("forgives spaces and small letters", () => {
    expect(splitFlightNo("cx 844", "CX")).toEqual(["CX", "844"])
  })

  it("still splits a number of no known shape", () => {
    expect(splitFlightNo("ABCDEFG", null)).toEqual(["AB", "CDEFG"])
  })
})

describe("remarkOf", () => {
  it("says arrived for a flight of today or before", () => {
    expect(remarkOf({ flightDate: "2026-09-19" }, "2026-11-29")).toBe("ARRIVED")
    expect(remarkOf({ flightDate: "2026-11-29" }, "2026-11-29")).toBe("ARRIVED")
  })

  it("says planned for a flight that is still to come", () => {
    expect(remarkOf({ flightDate: "2026-11-30" }, "2026-11-29")).toBe("PLANNED")
    expect(remarkOf({ flightDate: "2027-01-01" }, "2026-11-29")).toBe("PLANNED")
  })
})

describe("destinationText", () => {
  it("is the city alone where it has one airport", () => {
    expect(destinationText(HKG)).toBe("HONG KONG")
    expect(destinationText(airport("HND", "Tokyo", "JP"))).toBe("TOKYO")
    expect(destinationText(airport("ZRH", "Zürich", "CH"))).toBe("ZURICH")
  })

  it("leaves out the district the airport data adds in brackets", () => {
    expect(destinationText(DLC)).toBe("DALIAN")
    expect(destinationText(airport("CAN", "Guangzhou (Huadu)", "CN"))).toBe("GUANGZHOU")
    expect(destinationText(airport("TSA", "Taipei（Songshan）", "TW"))).toBe("TAIPEI")
  })

  it("adds the airport's code for a city with several airports", () => {
    expect(destinationText(PVG)).toBe("SHANGHAI-PVG")
    expect(destinationText(airport("SHA", "Shanghai (Minhang)", "CN"))).toBe("SHANGHAI-SHA")
    expect(destinationText(airport("WUH", "Wuhan (Huangpi)", "CN"))).toBe("WUHAN-WUH")
    expect(destinationText(airport("PKX", "Beijing", "CN"))).toBe("BEIJING-PKX")
    expect(destinationText(JFK)).toBe("NEW YORK-JFK")
    expect(destinationText(airport("CDG", "Paris (Roissy-en-France, Val-d'Oise)", "FR"))).toBe("PARIS-CDG")
  })

  it("does not take a city of the same name in another country for the same city", () => {
    // London in Ontario has one airport; London in the United Kingdom has several.
    expect(destinationText(airport("LHR", "London", "GB"))).toBe("LONDON-LHR")
    expect(destinationText(airport("YXU", "London", "CA"))).toBe("LONDON")
  })

  it("is the airport's code where there is no city the board can write", () => {
    expect(destinationText(airport("AAA", null))).toBe("AAA")
    expect(destinationText(airport("AAA", ""))).toBe("AAA")
    expect(destinationText(airport("PVG", "上海", "CN"))).toBe("PVG")
    expect(destinationText(airport("PVG", "(Pudong)", "CN"))).toBe("PVG")
  })

  it("never needs more than the twelve flaps of a phone for the cities with several airports of the log", () => {
    for (const each of [PVG, JFK, airport("SHA", "Shanghai (Minhang)", "CN"), airport("WUH", "Wuhan (Huangpi)", "CN")]) {
      expect(destinationText(each).length).toBeLessThanOrEqual(12)
    }
  })
})

describe("boardRow", () => {
  it("writes a flight across the columns of the wide board", () => {
    const row = boardRow(flight({ to: HKG }), DESKTOP_BOARD, REMARK.arrived)

    expect(row).toBe("CX" + "844 " + "HKG-HKG" + "HONG KONG   " + "2026-09-19" + "A359" + "62A " + "ARRIVED")
    expect(columns(row)).toEqual({
      flight: "CX844 ",
      route: "HKG-HKG",
      destination: "HONG KONG   ",
      date: "2026-09-19",
      type: "A359",
      seat: "62A ",
      remark: "ARRIVED",
    })
  })

  it("writes flight, destination and date on the phone board", () => {
    expect(boardRow(flight(), MOBILE_BOARD, REMARK.arrived)).toBe("CX" + "844 " + "NEW YORK-JFK" + "2026-09-19")
  })

  it("always has exactly one character for every flap", () => {
    const long = flight({
      flightNo: "CCA1234A",
      to: airport("XXX", "Saint-Jacques-de-la-Lande, Ille-et-Vilaine"),
      aircraft: "Some Very Long Aircraft Name",
      seat: "101AB",
    })
    for (const layout of [DESKTOP_BOARD, MOBILE_BOARD]) {
      for (const each of [flight(), long, flight({ flightNo: null, aircraft: null, seat: null })]) {
        const row = boardRow(each, layout, REMARK.updated)
        expect(row).toHaveLength(flapCount(layout))
        for (const char of row) expect(FLAP_CHARS).toContain(char)
      }
    }
  })

  it("is in English whatever names the airport has in Chinese", () => {
    const toShanghai = flight({ to: { ...PVG, cityZh: "上海" } })
    expect(columns(boardRow(toShanghai, DESKTOP_BOARD, REMARK.arrived)).destination).toBe("SHANGHAI-PVG")
  })

  it("has the same room for the destination on both boards: a city and the code of its airport", () => {
    const toShanghai = flight({ to: PVG })
    for (const layout of [DESKTOP_BOARD, MOBILE_BOARD]) {
      expect(columns(boardRow(toShanghai, layout, REMARK.arrived), layout).destination).toBe("SHANGHAI-PVG")
      expect(columns(boardRow(flight(), layout, REMARK.arrived), layout).destination).toBe("NEW YORK-JFK")
    }
  })

  it("cuts a destination that is too long at the end of a word", () => {
    const destination = (to: Airport) => columns(boardRow(flight({ to }), DESKTOP_BOARD, REMARK.arrived)).destination

    // With its code the city needs 14 flaps: the code is what goes.
    expect(destination(airport("IAD", "Washington", "US"))).toBe("WASHINGTON  ")
    // A name that is too long on its own loses its last words.
    expect(destination(airport("SGN", "Ho Chi Minh City", "VN"))).toBe("HO CHI MINH ")
    expect(destination(airport("GIG", "Rio De Janeiro", "BR"))).toBe("RIO DE      ")
    expect(destination(airport("SFO", "San Francisco", "US"))).toBe("SAN         ")
    // And one word that is too long is cut where the flaps end.
    expect(destination(airport("TRV", "Thiruvananthapuram", "IN"))).toBe("THIRUVANANTH")
  })

  it("shows the airport's code where it has no city the board can write", () => {
    expect(columns(boardRow(flight({ to: airport("AAA", null) }), DESKTOP_BOARD, REMARK.arrived)).destination).toBe(
      "AAA         ",
    )
  })

  it("shows the ICAO code of an aircraft type it knows", () => {
    const type = (aircraft: string | null) => columns(boardRow(flight({ aircraft }), DESKTOP_BOARD, REMARK.arrived)).type
    expect(type("Boeing 777-300ER")).toBe("B77W")
    expect(type("Boeing 737 MAX 8")).toBe("B38M")
    expect(type("A321")).toBe("A321")
  })

  it("cuts an aircraft type it does not know, and leaves a missing one blank", () => {
    const type = (aircraft: string | null) => columns(boardRow(flight({ aircraft }), DESKTOP_BOARD, REMARK.arrived)).type
    expect(type("C919-700")).toBe("C919")
    expect(type("Embraer E190")).toBe("EMBR")
    expect(type(null)).toBe("    ")
  })

  it("leaves the flaps of a missing seat or flight number blank", () => {
    const row = columns(boardRow(flight({ flightNo: null, seat: null }), DESKTOP_BOARD, REMARK.arrived))
    expect(row.flight).toBe("CX    ")
    expect(row.seat).toBe("    ")
  })

  it("shows the remark it is given", () => {
    expect(columns(boardRow(flight(), DESKTOP_BOARD, REMARK.new)).remark).toBe("NEW    ")
    expect(columns(boardRow(flight(), DESKTOP_BOARD, "")).remark).toBe("       ")
  })
})

describe("boardRows", () => {
  const remark = () => REMARK.arrived

  it("shows the first flights of the list, one to a row", () => {
    const flights = Array.from({ length: 12 }, (_, index) => flight({ id: index + 1, seat: `${index + 1}A` }))

    const wide = boardRows(flights, DESKTOP_BOARD, remark)
    expect(wide).toHaveLength(8)
    expect(wide.map((row) => columns(row).seat.trim())).toEqual(["1A", "2A", "3A", "4A", "5A", "6A", "7A", "8A"])

    expect(boardRows(flights, MOBILE_BOARD, remark)).toHaveLength(5)
  })

  it("leaves the rows below the last flight blank", () => {
    const rows = boardRows([flight(), flight({ id: 2 })], DESKTOP_BOARD, remark)
    expect(rows).toHaveLength(8)
    expect(rows[1]).toBe(boardRow(flight(), DESKTOP_BOARD, REMARK.arrived))
    expect(rows.slice(2)).toEqual(Array.from({ length: 6 }, () => blankRow(DESKTOP_BOARD)))
  })

  it("is all blank rows without flights", () => {
    expect(boardRows([], MOBILE_BOARD, remark)).toEqual(Array.from({ length: 5 }, () => " ".repeat(28)))
  })

  it("asks for the remark of each flight", () => {
    const rows = boardRows([flight({ id: 7 }), flight({ id: 8 })], DESKTOP_BOARD, (each) =>
      each.id === 7 ? REMARK.new : REMARK.arrived,
    )
    expect(rows.map((row) => columns(row).remark.trim())).toEqual(["NEW", "ARRIVED", "", "", "", "", "", ""])
  })
})
