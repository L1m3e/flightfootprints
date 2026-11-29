import "@fontsource/barlow-condensed/latin-600.css"
import "@/features/board/board.css"

import { useQuery } from "@tanstack/react-query"
import { RotateCw } from "lucide-react"
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react"
import { useTranslation } from "react-i18next"

import {
  boardRows,
  DESKTOP_BOARD,
  flapCount,
  MOBILE_BOARD,
  remarkOf,
  type BoardColumn,
  type BoardLayout,
} from "@/features/board/boardRows"
import { hasFlippedThisSession, rememberFlipped } from "@/features/board/boardSession"
import { FlapEngine } from "@/features/board/FlapEngine"
import type { FlipPlanOptions } from "@/features/board/flipPlan"
import { flightsQuery } from "@/features/flights/api"
import { isoDateFromToday } from "@/lib/format"
import { useMediaQuery } from "@/lib/useMediaQuery"

/** The face the flaps are set in, as the CSS font shorthand that asks the browser for it. */
const BOARD_FONT = '600 16px "Barlow Condensed"'

/** The gaps of the board, in pixels. Everything between them is flaps. */
interface BoardMetrics {
  /** Between two columns, and between the lamp and the first column. */
  columnGap: number
  /** Between the groups of one column: the airline code and the flight number. */
  groupGap: number
  rowGap: number
  /** The diameter of the lamp at the start of a row. */
  lamp: number
}

const WIDE_METRICS: BoardMetrics = { columnGap: 14, groupGap: 5, rowGap: 4, lamp: 9 }
const PHONE_METRICS: BoardMetrics = { columnGap: 8, groupGap: 3, rowGap: 3, lamp: 7 }

const flapsOf = (column: BoardColumn) => column.groups.reduce((sum, flaps) => sum + flaps, 0)

/** How much of a column's width is gaps: one pixel between flaps, and the gap between groups. */
function gapsIn(column: BoardColumn, metrics: BoardMetrics): number {
  const groups = column.groups.length
  return flapsOf(column) - groups + (groups - 1) * metrics.groupGap
}

/**
 * The custom properties board.css sizes the flaps from: how many there are in a row, and
 * how much of the row's width is not flaps.
 */
function boardSizes(layout: BoardLayout, metrics: BoardMetrics): CSSProperties {
  const gaps =
    metrics.lamp +
    layout.columns.length * metrics.columnGap +
    layout.columns.reduce((sum, column) => sum + gapsIn(column, metrics), 0)

  return {
    "--board-flaps": flapCount(layout),
    "--board-gaps": `${gaps}px`,
    "--board-column-gap": `${metrics.columnGap}px`,
    "--board-group-gap": `${metrics.groupGap}px`,
    "--board-row-gap": `${metrics.rowGap}px`,
    "--board-lamp": `${metrics.lamp}px`,
  } as CSSProperties
}

/** True once the board's typeface is there, or after a moment if it does not come. */
function useBoardFont(): boolean {
  const [ready, setReady] = useState(() => document.fonts.check(BOARD_FONT))

  useEffect(() => {
    if (ready) return
    let waiting = true
    const done = () => {
      if (waiting) setReady(true)
    }
    // Flipping in a fallback face and then changing every letter would look worse than
    // starting a moment later. But a font that never arrives must not hold the board up.
    const giveUp = window.setTimeout(done, 1200)
    document.fonts.load(BOARD_FONT).then(done, done)
    return () => {
      waiting = false
      window.clearTimeout(giveUp)
    }
  }, [ready])

  return ready
}

/** Whether a good part of the element is on screen. */
function useInView(element: RefObject<Element | null>): boolean {
  // A browser without the observer cannot tell, so the board counts as visible there.
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined")

  useEffect(() => {
    if (!element.current || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver((entries) => setInView(entries.some((entry) => entry.isIntersecting)), {
      threshold: 0.25,
    })
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [element])

  return inView
}

/**
 * One character of the board. It takes no props and never renders again: the engine
 * writes the characters into these elements itself (see FlapEngine for the structure).
 */
const Flap = memo(function Flap() {
  return (
    <span className="flap">
      <span className="flap-half flap-upper" />
      <span className="flap-half flap-lower" />
      <span className="flap-leaf">
        <span className="flap-half flap-upper" />
        <span className="flap-half flap-lower" />
      </span>
    </span>
  )
})

export type Lamp = "off" | "on" | "blink"

/** What sets one row apart from the others: its lamp, and the colour of its remark. */
export interface RowMark {
  lamp: Lamp
  amberRemark: boolean
}

const UNMARKED: RowMark = { lamp: "off", amberRemark: false }

const BoardRow = memo(function BoardRow({ layout, lamp, amberRemark }: RowMark & { layout: BoardLayout }) {
  return (
    <div className="board-row" data-lamp={lamp} data-remark={amberRemark ? "amber" : undefined}>
      <span className="board-lamp" />
      {layout.columns.map((column) => (
        <span key={column.id} className="board-column" data-column={column.id}>
          {column.groups.map((flaps, group) => (
            <span key={group} className="board-group">
              {Array.from({ length: flaps }, (_, flap) => (
                <Flap key={flap} />
              ))}
            </span>
          ))}
        </span>
      ))}
    </div>
  )
})

interface BoardFlapsProps {
  layout: BoardLayout
  metrics: BoardMetrics
  /** What the board should say: a character for every flap. Null while that is not known. */
  rows: string[] | null
  /**
   * How the board opens. With rows given here, it first shows these and then flips to
   * `rows` as soon as it is on screen. With null it shows `rows` at once.
   * Only looked at when the board opens; changes after that are ignored.
   */
  openFrom: string[] | null
  /** The rhythm of the opening flip, where it is not the usual one. */
  openOptions?: FlipPlanOptions
  /** False where the visitor asked for less motion: every text is put up at once. */
  animate: boolean
  /** The rows that are marked, by their index. */
  marks?: Readonly<Record<number, RowMark>>
  /** Called when the board has opened: at once, or when its opening flip has ended. */
  onOpened: () => void
}

/**
 * The rows of flaps and the engine that moves them. A new one is mounted whenever the
 * layout changes or the board is to flip in from the start again, which is simpler and
 * safer than teaching one engine to change its shape.
 */
function BoardFlaps({ layout, metrics, rows, openFrom, openOptions, animate, marks, onOpened }: BoardFlapsProps) {
  const element = useRef<HTMLDivElement>(null)
  const inView = useInView(element)

  // The engine together with how far this mount has got. Kept in one object, so that when
  // React mounts the component a second time (as it does in development) the new engine
  // starts with a clean slate instead of inheriting "already opened" from the first.
  const board = useRef<{ engine: FlapEngine; primed: boolean; opened: boolean } | null>(null)

  // What the opening needs, as it is at the moment the board opens.
  const opening = useRef({ openFrom, openOptions, onOpened })
  useLayoutEffect(() => {
    opening.current = { openFrom, openOptions, onOpened }
  })

  useLayoutEffect(() => {
    if (!element.current) return
    const engine = new FlapEngine(element.current)
    board.current = { engine, primed: false, opened: false }
    return () => {
      engine.destroy()
      board.current = null
    }
  }, [layout])

  // Rows are compared as text: the same rows in a new array are not a change.
  const text = rows?.join("\n") ?? null

  useEffect(() => {
    const state = board.current
    if (!state || text === null) return
    const wanted = text.split("\n")
    const { engine } = state

    if (state.opened) {
      // The flights changed while the board was up: flip the units that differ. Nobody
      // watches a board that is scrolled away, so there the text is simply replaced.
      if (animate && inView) void engine.flipTo(wanted)
      else engine.show(wanted)
      return
    }

    const { openFrom, openOptions } = opening.current
    if (!animate || openFrom === null) {
      engine.show(wanted)
      state.opened = true
      opening.current.onOpened()
      return
    }
    if (!state.primed) {
      engine.show(openFrom)
      state.primed = true
    }
    // The opening flip is worth seeing, so it waits until the board is on screen.
    if (!inView) return
    state.opened = true
    void engine.flipTo(wanted, openOptions).then(() => {
      // Whether it ran to its end or was overtaken by a change of the flights: the board
      // is open now. Unless this engine is gone, and with it the board it belonged to.
      if (board.current === state) opening.current.onOpened()
    })
  }, [text, animate, inView])

  return (
    <div ref={element} className="board-frame" aria-hidden="true">
      <div className="board-rows" style={boardSizes(layout, metrics)}>
        <div className="board-headings">
          <span className="board-lamp" style={{ visibility: "hidden" }} />
          {layout.columns.map((column) => (
            <span
              key={column.id}
              className="board-heading"
              style={{ width: `calc(var(--flap-w) * ${flapsOf(column)} + ${gapsIn(column, metrics)}px)` }}
            >
              {column.zh} {column.en}
            </span>
          ))}
        </div>
        {Array.from({ length: layout.rows }, (_, row) => (
          <BoardRow key={row} layout={layout} {...(marks?.[row] ?? UNMARKED)} />
        ))}
      </div>
    </div>
  )
}

/** A row as the text of its columns, without the blanks that fill up the flaps. */
function columnTexts(row: string, layout: BoardLayout): string[] {
  let start = 0
  return layout.columns.map((column) =>
    column.groups
      .map((flaps) => row.slice(start, (start += flaps)).trim())
      .filter(Boolean)
      .join(" "),
  )
}

/**
 * The same content as the board, as a table that only screen readers get. The flaps
 * themselves are hidden from them: half letters in a few thousand elements say nothing.
 */
function BoardTable({ layout, rows, caption }: { layout: BoardLayout; rows: string[]; caption: string }) {
  const { t } = useTranslation()
  const flights = rows.filter((row) => row.trim() !== "")

  return (
    <table className="board-table">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {layout.columns.map((column) => (
            <th key={column.id} scope="col">
              {t(`board.columns.${column.id}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {flights.map((row, index) => (
          <tr key={index}>
            {columnTexts(row, layout).map((text, column) => (
              <td key={column}>{text}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * A departure board of the kind airports had in the last century, showing the most
 * recent flights of the log: eight on a wide screen, five on a phone.
 *
 * What is on the flaps is always English capitals, as on the board of an international
 * airport, whatever language the site is in. Only the controls around it are translated.
 *
 * The first time in a browser session the rows flip in from blank. After that the board
 * is simply there, and flips only what changes.
 */
export function SplitFlapBoard() {
  const { t } = useTranslation()
  const { data: flights, isError } = useQuery(flightsQuery)

  const wide = useMediaQuery("(min-width: 768px)")
  const layout = wide ? DESKTOP_BOARD : MOBILE_BOARD
  const lessMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
  const fontReady = useBoardFont()

  // Whether the next board that is mounted flips its rows in from blank.
  const [flipIn, setFlipIn] = useState(() => !hasFlippedThisSession())
  // Counts the replays. A new number mounts a new board.
  const [round, setRound] = useState(0)

  const today = isoDateFromToday(0)
  const rows = useMemo(
    () => (flights && fontReady ? boardRows(flights, layout, (flight) => remarkOf(flight, today)) : null),
    [flights, fontReady, layout, today],
  )
  const blank = useMemo(() => boardRows([], layout, () => ""), [layout])

  const onOpened = useCallback(() => {
    rememberFlipped()
    setFlipIn(false)
  }, [])

  function replay() {
    setFlipIn(true)
    setRound((count) => count + 1)
  }

  // Without flights there is nothing to put on a board; the timeline below says so, or
  // says that loading failed. While the flights are on their way the board is up, blank.
  if (isError || flights?.length === 0) return null

  return (
    <section className="board" aria-label={t("board.title")}>
      <div className="board-top">
        {/* Printed on the board like the column headings, in both languages. */}
        <p className="board-title" aria-hidden="true">
          最近航班 RECENT FLIGHTS
        </p>
        {/* With less motion nothing flips, so there is nothing to replay. */}
        {!lessMotion && (
          <div className="board-controls">
            <button type="button" className="board-button" onClick={replay} aria-label={t("board.replay")}>
              <RotateCw aria-hidden="true" />
              <span className="board-button-text">{t("board.replay")}</span>
            </button>
          </div>
        )}
      </div>

      <BoardFlaps
        key={`${wide ? "wide" : "phone"}-${round}`}
        layout={layout}
        metrics={wide ? WIDE_METRICS : PHONE_METRICS}
        rows={rows}
        openFrom={flipIn ? blank : null}
        animate={!lessMotion}
        onOpened={onOpened}
      />

      {rows && <BoardTable layout={layout} rows={rows} caption={t("board.title")} />}
    </section>
  )
}
