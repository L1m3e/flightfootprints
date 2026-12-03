import "@fontsource/barlow-condensed/latin-600.css"
import "@/features/board/board.css"

import { useQuery } from "@tanstack/react-query"
import { RotateCw, Volume2, VolumeX } from "lucide-react"
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from "react"
import { useTranslation } from "react-i18next"
import { useSearchParams } from "react-router"

import {
  announcedRow,
  announcementTiming,
  hasAnnouncement,
  readAnnouncement,
  remarkWith,
  rowsBefore,
  withoutAnnouncement,
} from "@/features/board/announcement"
import {
  boardRows,
  DESKTOP_BOARD,
  drumsOf,
  flapCount,
  MOBILE_BOARD,
  type BoardColumn,
  type BoardLayout,
} from "@/features/board/boardRows"
import { hasFlippedThisSession, rememberFlipped } from "@/features/board/boardSession"
import { FlapEngine } from "@/features/board/FlapEngine"
import { flapSound } from "@/features/board/flapSound"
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
  /** What the board shows while `rows` is not known, if it is to show anything but blanks. */
  holding?: string[] | null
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
function BoardFlaps({
  layout,
  metrics,
  rows,
  holding = null,
  openFrom,
  openOptions,
  animate,
  marks,
  onOpened,
}: BoardFlapsProps) {
  const element = useRef<HTMLDivElement>(null)
  const inView = useInView(element)

  // The engine together with how far this mount has got. Kept in one object, so that when
  // React mounts the component a second time (as it does in development) the new engine
  // starts with a clean slate instead of inheriting "already opened" from the first.
  const board = useRef<{ engine: FlapEngine; primed: boolean; opened: boolean; text: string | null } | null>(null)

  // What the opening needs, as it is at the moment the board opens.
  const opening = useRef({ openFrom, openOptions, onOpened })
  useLayoutEffect(() => {
    opening.current = { openFrom, openOptions, onOpened }
  })

  useLayoutEffect(() => {
    if (!element.current) return
    const engine = new FlapEngine(element.current, drumsOf(layout))
    // Silent unless the visitor has turned the sound on.
    engine.onFlaps = flapSound.flaps
    board.current = { engine, primed: false, opened: false, text: null }
    return () => {
      engine.destroy()
      board.current = null
    }
  }, [layout])

  // Rows are compared as text: the same rows in a new array are not a change.
  const text = rows?.join("\n") ?? null
  const holdingText = holding?.join("\n") ?? null

  useEffect(() => {
    const state = board.current
    if (!state) return
    const { engine } = state

    if (text === null) {
      if (holdingText !== null && !state.opened) engine.show(holdingText.split("\n"))
      return
    }
    const wanted = text.split("\n")

    if (state.opened) {
      if (text === state.text) {
        // Nothing new to show. In particular, a board that scrolls out of view and back
        // while it flips is left alone: the flip it started runs to its end. Only a
        // visitor who has just asked for less motion stops one that is under way.
        if (!animate && engine.busy) engine.show(wanted)
        return
      }
      // The flights changed while the board was up: flip the units that differ. Nobody
      // watches a board that is scrolled away, so there the text is simply replaced.
      state.text = text
      if (animate && inView) void engine.flipTo(wanted)
      else engine.show(wanted)
      return
    }

    const { openFrom, openOptions } = opening.current
    if (!animate || openFrom === null) {
      engine.show(wanted)
      state.opened = true
      state.text = text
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
    state.text = text
    void engine.flipTo(wanted, openOptions).then(() => {
      // Whether it ran to its end or was overtaken by a change of the flights: the board
      // is open now. Unless this engine is gone, and with it the board it belonged to.
      if (board.current === state) opening.current.onOpened()
    })
  }, [text, holdingText, animate, inView])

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

/** How long a flight that was just entered keeps its lamp blinking and its amber remark. */
const ANNOUNCED_FOR_MS = 5000

/**
 * A departure board of the kind airports had in the last century, showing the most
 * recent flights of the log: eight on a wide screen, five on a phone.
 *
 * What is on the flaps is always English capitals, as on the board of an international
 * airport, whatever language the site is in. Only the controls around it are translated.
 *
 * When it moves:
 * - The first time in a browser session the rows flip in from blank. After that the
 *   board is simply there.
 * - Coming back from the form with `?new=<id>` in the address, the board starts as it was
 *   without that flight and flips to the list as it is now: the rows above stay, the rows
 *   below each turn into the one above, and the new row comes last. Its lamp then blinks
 *   and its remark says NEW in amber for a few seconds before it turns to ARRIVED.
 * - With `?updated=<id>` only the row of that flight flips in, marked UPDATED.
 * - Whenever the flights change while the board is up, only the units that differ flip.
 */
export function SplitFlapBoard() {
  const { t } = useTranslation()
  const { data: flights, isError, isFetching } = useQuery(flightsQuery)
  const [searchParams, setSearchParams] = useSearchParams()

  const wide = useMediaQuery("(min-width: 768px)")
  const layout = wide ? DESKTOP_BOARD : MOBILE_BOARD
  const lessMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
  const fontReady = useBoardFont()
  const soundOn = useSyncExternalStore(flapSound.subscribe, flapSound.isEnabled)

  // Whether the next board that is mounted flips its rows in from blank.
  const [flipIn, setFlipIn] = useState(() => !hasFlippedThisSession())
  // Counts the replays. A new number mounts a new board.
  const [round, setRound] = useState(0)
  // Whether a board has opened: shown its rows, or finished flipping them in.
  const [opened, setOpened] = useState(false)
  // The flight the address asks the board to announce. Read once: the address is tidied
  // up as soon as the flight is on the board, while the lamp is still blinking.
  const [announcement, setAnnouncement] = useState(() => readAnnouncement(searchParams))

  // Right after saving, the list in memory is the one from before. An announcement can
  // only be shown from the list that contains the change, so the board waits for it.
  const waitingForList = announcement !== null && !opened && isFetching
  const row = announcement && flights && !waitingForList ? announcedRow(flights, layout, announcement.id) : -1
  // A flight that is not on the board (an old one, added late) is not announced on it.
  const announced = row >= 0 ? announcement : null

  const today = isoDateFromToday(0)
  const rows = useMemo(
    () => (flights && fontReady && !waitingForList ? boardRows(flights, layout, remarkWith(announced, today)) : null),
    [flights, fontReady, waitingForList, layout, announced, today],
  )
  // While the board waits for the new list, it already shows what the flip will start
  // from, worked out from the list in memory: the board as the visitor last saw it.
  const holding = useMemo(
    () => (announcement && flights && fontReady && waitingForList ? rowsBefore(announcement, flights, layout, today) : null),
    [announcement, flights, fontReady, waitingForList, layout, today],
  )
  // How the board opens: from the list before the announced flight, from blank the first
  // time in a session, and otherwise with everything in place.
  const openFrom = useMemo(() => {
    if (announced && flights && !opened) return rowsBefore(announced, flights, layout, today)
    return flipIn ? boardRows([], layout, () => "") : null
  }, [announced, flights, opened, layout, today, flipIn])
  const openOptions = useMemo(
    () => (announced && !opened ? announcementTiming(announced, row) : undefined),
    [announced, opened, row],
  )
  const marks = useMemo(
    () => (announced ? { [row]: { lamp: opened ? "blink" : "off", amberRemark: true } satisfies RowMark } : undefined),
    [announced, row, opened],
  )

  const onOpened = useCallback(() => {
    rememberFlipped()
    setFlipIn(false)
    setOpened(true)
  }, [])

  // The announcement is over a few seconds after the flight is on the board: the remark
  // turns to what it usually says and the lamp goes out.
  const announcing = announced !== null && opened
  useEffect(() => {
    if (!announcing) return
    const timer = window.setTimeout(() => setAnnouncement(null), ANNOUNCED_FOR_MS)
    return () => window.clearTimeout(timer)
  }, [announcing])

  // The address keeps `?new=` only until the flight is on the board. After that a reload
  // must not replay it. An announcement the board cannot show is removed right away.
  const shown = opened || isError || (announcement !== null && !waitingForList && flights !== undefined && row < 0)
  const tidyAddress = hasAnnouncement(searchParams) && (announcement === null || shown)
  useEffect(() => {
    if (tidyAddress) setSearchParams((params) => withoutAnnouncement(params), { replace: true })
  }, [tidyAddress, setSearchParams])

  function replay() {
    setAnnouncement(null)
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
        {/* With less motion nothing flips, so there is nothing to replay and nothing to hear. */}
        {!lessMotion && (
          <div className="board-controls">
            <button type="button" className="board-button" onClick={replay} aria-label={t("board.replay")}>
              <RotateCw aria-hidden="true" />
              <span className="board-button-text">{t("board.replay")}</span>
            </button>
            {/* The click on this switch is also what allows the browser to play anything. */}
            <button
              type="button"
              className="board-button"
              aria-pressed={soundOn}
              aria-label={t("board.sound")}
              onClick={() => flapSound.setEnabled(!soundOn)}
            >
              {soundOn ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
              <span className="board-button-text">{t("board.soundShort")}</span>
            </button>
          </div>
        )}
      </div>

      <BoardFlaps
        key={`${wide ? "wide" : "phone"}-${round}`}
        layout={layout}
        metrics={wide ? WIDE_METRICS : PHONE_METRICS}
        rows={rows}
        holding={holding}
        openFrom={openFrom}
        openOptions={openOptions}
        animate={!lessMotion}
        marks={marks}
        onOpened={onOpened}
      />

      {rows && <BoardTable layout={layout} rows={rows} caption={t("board.title")} />}
    </section>
  )
}
