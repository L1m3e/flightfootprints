import { aircraftTypeOf } from "@/features/aircraft/aircraftTypes"
import { fitToWidth, toBoardText } from "@/features/board/boardText"
import { CITIES_WITH_SEVERAL_AIRPORTS } from "@/features/board/citiesWithSeveralAirports"
import { DIGIT_FLAPS, FLAP_CHARS } from "@/features/board/flapSequence"
import type { Airport, Flight } from "@/features/flights/api"

export type BoardColumnId = "flight" | "route" | "destination" | "date" | "type" | "seat" | "remark"

export interface BoardColumn {
  id: BoardColumnId
  /**
   * The heading, printed on the board in both languages like the signs of an
   * international airport. It is part of the object and does not follow the language of
   * the site.
   */
  zh: string
  en: string
  /**
   * How many flaps the column has. More than one number means groups with a small gap
   * between them: the flight column shows the airline code and the number apart.
   */
  groups: readonly number[]
  /**
   * The drum of the column's units, where it is not the full one. The date has units with
   * digits only, like the number modules of a real board: its flaps go through digits to
   * their digit, not through the alphabet first.
   */
  drum?: string
}

export interface BoardLayout {
  /** How many flights the board shows. */
  rows: number
  columns: readonly BoardColumn[]
}

const FLIGHT: BoardColumn = { id: "flight", zh: "航班", en: "FLIGHT", groups: [2, 4] }
/**
 * Twelve flaps: room for a city and the code of its airport (SHANGHAI-PVG, NEW YORK-JFK).
 * A longer name is cut at the end of a word.
 */
const DESTINATION: BoardColumn = { id: "destination", zh: "目的地", en: "DESTINATION", groups: [12] }
const DATE: BoardColumn = { id: "date", zh: "日期", en: "DATE", groups: [10], drum: DIGIT_FLAPS }

/** The board on a screen with room for it: 50 flaps to a row. */
export const DESKTOP_BOARD: BoardLayout = {
  rows: 8,
  columns: [
    FLIGHT,
    { id: "route", zh: "航线", en: "ROUTE", groups: [7] },
    DESTINATION,
    DATE,
    { id: "type", zh: "机型", en: "TYPE", groups: [4] },
    { id: "seat", zh: "座位", en: "SEAT", groups: [4] },
    { id: "remark", zh: "备注", en: "REMARK", groups: [7] },
  ],
}

/** The board on a phone: 28 flaps to a row. */
export const MOBILE_BOARD: BoardLayout = {
  rows: 5,
  columns: [FLIGHT, DESTINATION, DATE],
}

/** What the remark column can say. Each fits its seven flaps. */
export const REMARK = {
  arrived: "ARRIVED",
  /** A flight entered ahead of its date. */
  planned: "PLANNED",
  new: "NEW",
  updated: "UPDATED",
} as const

export type Remark = (typeof REMARK)[keyof typeof REMARK]

/** How many flaps one row of the board has. */
export function flapCount(layout: BoardLayout): number {
  return layout.columns.reduce((count, column) => count + column.groups.reduce((sum, flaps) => sum + flaps, 0), 0)
}

/** The drum of every unit of a row, from left to right. */
export function drumsOf(layout: BoardLayout): string[] {
  return layout.columns.flatMap((column) =>
    column.groups.flatMap((flaps) => Array.from({ length: flaps }, () => column.drum ?? FLAP_CHARS)),
  )
}

/**
 * Where a column's flaps are within a row: the index of its first flap and the index
 * after its last. Null for a column the layout does not show.
 */
export function columnRange(layout: BoardLayout, id: BoardColumnId): [start: number, end: number] | null {
  let start = 0
  for (const column of layout.columns) {
    const flaps = column.groups.reduce((sum, count) => sum + count, 0)
    if (column.id === id) return [start, start + flaps]
    start += flaps
  }
  return null
}

/**
 * "CX844" as the board shows it: the airline's code and the number, apart.
 *
 * The code is the airline's own where the number starts with it. Otherwise the number is
 * read by its shape: two characters, or three where two would leave a letter in front of
 * the digits (CCA1234). A flight without a number still shows the airline's code.
 */
export function splitFlightNo(flightNo: string | null, airlineIata: string | null): [code: string, number: string] {
  const text = toBoardText(flightNo).replaceAll(" ", "")
  const airline = toBoardText(airlineIata)
  if (!text) return [airline, ""]

  if (airline && text.startsWith(airline) && /^\d/.test(text.slice(airline.length))) {
    return [airline, text.slice(airline.length)]
  }
  const parts = /^([A-Z0-9]{2,3}?)(\d{1,4}[A-Z]?)$/.exec(text)
  return parts ? [parts[1], parts[2]] : [text.slice(0, 2), text.slice(2)]
}

/** Arrived, or still to come for a flight dated after `today` ("YYYY-MM-DD"). */
export function remarkOf(flight: Pick<Flight, "flightDate">, today: string): Remark {
  // Dates in this form sort like the text they are written as.
  return flight.flightDate > today ? REMARK.planned : REMARK.arrived
}

/**
 * The city of an airport as the list of cities with several airports names it: country
 * and city in capitals, without what the airport data adds in brackets. "Shanghai
 * (Pudong)" in CN is "CN:SHANGHAI". scripts/update-airports.mjs builds the same key.
 */
function cityKey(airport: Pick<Airport, "city" | "country">, city: string): string {
  return `${airport.country}:${city.toUpperCase()}`
}

/**
 * Where a flight goes, as a board says it: the city, and for a city with several
 * airports the code of the one it is, joined with a hyphen.
 *
 *   Hong Kong            HONG KONG
 *   Dalian (Ganjingzi)   DALIAN          the only airport of the city: the district says nothing
 *   Shanghai (Pudong)    SHANGHAI-PVG    Shanghai also has SHA
 *   New York (JFK)       NEW YORK-JFK
 *
 * What the airport data puts in brackets after a city (a district, mostly) is left out:
 * the code says which airport it is in three letters, the district needs ten. An airport
 * without a city, or with one the board cannot write, shows its code alone.
 */
export function destinationText(airport: Pick<Airport, "iata" | "city" | "country">): string {
  const city = (airport.city ?? "").split(/[(（]/)[0].trim()
  const text = toBoardText(city)
  if (!text) return airport.iata

  return CITIES_WITH_SEVERAL_AIRPORTS.has(cityKey(airport, city)) ? `${text}-${airport.iata}` : text
}

/** The ICAO type code where the aircraft is a known one, and otherwise what was typed, cut to fit. */
function aircraftText(aircraft: string | null): string {
  return aircraftTypeOf(aircraft) ?? toBoardText(aircraft)
}

/** What each column says about a flight, one text per group of flaps. */
function columnTexts(column: BoardColumnId, flight: Flight, remark: string): string[] {
  switch (column) {
    case "flight":
      return splitFlightNo(flight.flightNo, flight.airline.iata)
    case "route":
      return [`${flight.from.iata}-${flight.to.iata}`]
    case "destination":
      return [destinationText(flight.to)]
    case "date":
      return [flight.flightDate]
    case "type":
      return [aircraftText(flight.aircraft)]
    case "seat":
      return [flight.seat ?? ""]
    case "remark":
      return [remark]
  }
}

/** A row with nothing on it: every flap blank. */
export function blankRow(layout: BoardLayout): string {
  return " ".repeat(flapCount(layout))
}

/**
 * One flight as one row of the board: a character for every flap, from left to right.
 * Each text is cut to its group of flaps and filled up with blanks, so the row always has
 * exactly as many characters as the board has flaps.
 */
export function boardRow(flight: Flight, layout: BoardLayout, remark: string): string {
  return layout.columns
    .flatMap((column) => {
      const texts = columnTexts(column.id, flight, remark)
      return column.groups.map((flaps, group) => fitToWidth(toBoardText(texts[group]), flaps).padEnd(flaps, " "))
    })
    .join("")
}

/**
 * The whole board: the first flights of the list, one row each, and blank rows below
 * them while there are fewer flights than rows.
 *
 * @param flights newest first, as the API returns them
 * @param remarkFor what the remark column says for a flight
 */
export function boardRows(flights: readonly Flight[], layout: BoardLayout, remarkFor: (flight: Flight) => string): string[] {
  const rows = flights.slice(0, layout.rows).map((flight) => boardRow(flight, layout, remarkFor(flight)))
  while (rows.length < layout.rows) rows.push(blankRow(layout))
  return rows
}
