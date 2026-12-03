import { FLAP_CHARS, flapChar } from "@/features/board/flapSequence"
import { planFlips, type FlipPlanOptions, type UnitFlip } from "@/features/board/flipPlan"

/**
 * The falling leaf: hinged on the line through the middle of the unit, it starts upright
 * over the upper half and ends hanging over the lower half. Its front carries the upper
 * half of the old character, its back the lower half of the new one.
 */
const LEAF_FALL: Keyframe[] = [{ transform: "rotateX(0deg)" }, { transform: "rotateX(-180deg)" }]

/**
 * The longest step the engine's clock takes from one frame to the next. A gap far beyond
 * a late frame (the laptop was asleep, a debugger held the page) is counted as this much,
 * so the board picks up where it was instead of jumping to the end.
 */
const LONGEST_FRAME_MS = 250

/**
 * How far a unit may fall behind its plan before it starts to skip flaps. On a page that
 * cannot keep up, a unit first simply takes longer: every flap is still shown, the unit
 * just lands later. Only when it is this far behind does it leave flaps out, so that a
 * very slow device does not flip for half a minute.
 */
const LONGEST_DELAY_MS = 1500

/** One character of the board: the two halves that stand still and the leaf that falls. */
interface Unit {
  upper: Text
  lower: Text
  front: Text
  back: Text
  leaf: HTMLElement
  /** The leaf's animation, made on the first flip and started again for every flap. */
  fall: Animation | null
  /** What the unit shows, or the character whose flap is falling into place right now. */
  char: string
  /** What the unit is in the middle of, if anything. */
  flip: UnitFlip | null
  /** The index of the last flap that started to fall; -1 before the first. */
  falling: number
  /** By how much the unit's plan has been pushed back because frames came late. */
  late: number
}

/** The text node of an element. React leaves these elements empty, so the engine owns their content. */
function textOf(element: Element): Text {
  if (element.firstChild instanceof Text) return element.firstChild
  const text = document.createTextNode("")
  element.replaceChildren(text)
  return text
}

/**
 * Drives the flaps of a board that is already in the page. Outside React on purpose: a
 * board of 400 units changes a few thousand characters during one flip, and none of
 * that should make React render anything.
 *
 * The engine expects, in document order, one element with the class `board-row` for each
 * row and in it one `flap` for each unit, built like this:
 *
 *   <span class="flap">
 *     <span class="flap-half flap-upper"></span>
 *     <span class="flap-half flap-lower"></span>
 *     <span class="flap-leaf">
 *       <span class="flap-half flap-upper"></span>      the front of the leaf
 *       <span class="flap-half flap-lower"></span>      its back
 *     </span>
 *   </span>
 */
export class FlapEngine {
  private readonly units: Unit[][]
  /** The drum of each unit of a row, from left to right; the full drum where none is given. */
  private readonly drums: readonly string[]
  private flipping: Unit[] = []
  /** Milliseconds of flipping since the current flip began. Stands still while the page is hidden. */
  private clock = 0
  private lastFrame: number | null = null
  private frame = 0
  private done: ((completed: boolean) => void) | null = null
  /** Called once per frame in which flaps started to fall, with their number. */
  onFlaps: ((count: number) => void) | null = null

  /**
   * @param board the element that contains the rows
   * @param drums the drum of each unit of a row, for the units that do not have the full one
   */
  constructor(board: Element, drums: readonly string[] = []) {
    this.drums = drums
    this.units = Array.from(board.querySelectorAll(".board-row"), (row) =>
      Array.from(row.querySelectorAll(".flap"), (flap) => {
        const leaf = flap.children[2] as HTMLElement
        return {
          upper: textOf(flap.children[0]),
          lower: textOf(flap.children[1]),
          front: textOf(leaf.children[0]),
          back: textOf(leaf.children[1]),
          leaf,
          fall: null,
          char: " ",
          flip: null,
          falling: -1,
          late: 0,
        }
      }),
    )
    document.addEventListener("visibilitychange", this.onVisibilityChange)
  }

  /** Whether flaps are falling or about to. */
  get busy(): boolean {
    return this.flipping.length > 0
  }

  /** Puts the text on the board at once, without any flipping. */
  show(rows: readonly string[]): void {
    this.stop(false)
    this.units.forEach((row, rowIndex) => {
      row.forEach((unit, unitIndex) => {
        unit.char = flapChar(rows[rowIndex]?.[unitIndex] ?? " ", this.drums[unitIndex] ?? FLAP_CHARS)
        this.rest(unit)
      })
    })
  }

  /**
   * Flips from what the board shows to `rows`. Units that already show their character
   * stay as they are. A flip that is still running is cut short: every unit goes on from
   * the flap it has reached.
   *
   * @returns a promise for whether the flip ran to its end (true), or was replaced by
   *          another call or by the end of the engine (false)
   */
  flipTo(rows: readonly string[], options?: FlipPlanOptions): Promise<boolean> {
    this.stop(false)

    const shown = this.units.map((row) => row.map((unit) => unit.char).join(""))
    const wanted = this.units.map((row, index) => (rows[index] ?? "").slice(0, row.length))
    const flips = planFlips(shown, wanted, { ...options, drums: this.drums })
    if (flips.length === 0) return Promise.resolve(true)

    this.flipping = flips.map((flip) => {
      const unit = this.units[flip.row][flip.unit]
      unit.flip = flip
      unit.falling = -1
      unit.late = 0
      return unit
    })
    this.clock = 0
    this.lastFrame = null
    this.requestFrame()
    return new Promise((resolve) => {
      this.done = resolve
    })
  }

  /** Stops everything. The engine cannot be used afterwards. */
  destroy(): void {
    this.stop(false)
    document.removeEventListener("visibilitychange", this.onVisibilityChange)
    for (const unit of this.units.flat()) {
      unit.fall?.cancel()
      unit.fall = null
    }
    this.onFlaps = null
  }

  /** Ends the running flip, if there is one, with every unit resting on the flap it has reached. */
  private stop(completed: boolean): void {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    for (const unit of this.flipping) this.rest(unit)
    this.flipping = []

    const done = this.done
    this.done = null
    done?.(completed)
  }

  /** Brings a unit to rest on its character: both halves show it and the leaf is put away. */
  private rest(unit: Unit): void {
    unit.flip = null
    unit.falling = -1
    unit.upper.data = unit.char
    unit.lower.data = unit.char
    unit.fall?.cancel()
    unit.leaf.style.visibility = ""
  }

  /** Lets the next flap of a unit fall. */
  private drop(unit: Unit, flip: UnitFlip, index: number): void {
    const next = flip.chars[index]

    // The leaf jumps back up. It leaves the lower half, which has to show the lower half
    // of the old character for as long as the leaf is on its way down again.
    unit.lower.data = unit.char
    unit.front.data = unit.char
    unit.back.data = next
    // Behind the leaf, the upper half of the new character waits to be uncovered.
    unit.upper.data = next

    // The leaf is out of sight between flips (see board.css).
    if (unit.falling === -1) unit.leaf.style.visibility = "visible"

    if (unit.fall === null) {
      // Gravity: slow at the top, fastest when it lands. The leaf then stays down (fill)
      // until the next flap starts or the unit comes to rest.
      unit.fall = unit.leaf.animate(LEAF_FALL, { duration: flip.flapMs, easing: "ease-in", fill: "forwards" })
    } else {
      if (unit.falling === -1) unit.fall.effect?.updateTiming({ duration: flip.flapMs })
      unit.fall.currentTime = 0
      unit.fall.play()
    }
    unit.char = next
    unit.falling = index
  }

  private requestFrame(): void {
    if (this.frame === 0 && !document.hidden) this.frame = requestAnimationFrame(this.onFrame)
  }

  private readonly onFrame = (time: number): void => {
    this.frame = 0
    this.clock += this.lastFrame === null ? 0 : Math.min(time - this.lastFrame, LONGEST_FRAME_MS)
    this.lastFrame = time

    let started = 0
    const unfinished: Unit[] = []
    for (const unit of this.flipping) {
      const flip = unit.flip
      if (flip === null) continue

      const running = this.clock - flip.startMs - unit.late
      if (running < 0) {
        unfinished.push(unit)
        continue
      }

      // The flap that should be falling by now, according to the plan.
      let due = Math.floor(running / flip.flapMs)
      const next = unit.falling + 1
      if (due > next) {
        // The frame came late and the unit is more than one flap behind. It does not
        // jump ahead: its plan is pushed back by the flaps it missed, so the next one
        // falls now and the rest follow at the usual pace. Once the unit has been pushed
        // back as far as it may be, it leaves flaps out instead.
        const pushedBack = Math.min(due - next, Math.floor((LONGEST_DELAY_MS - unit.late) / flip.flapMs))
        if (pushedBack > 0) {
          unit.late += pushedBack * flip.flapMs
          due -= pushedBack
        }
      }

      if (due >= flip.chars.length) {
        // The last flap has had its time to land.
        unit.char = flip.chars[flip.chars.length - 1]
        this.rest(unit)
        continue
      }
      unfinished.push(unit)
      if (due > unit.falling) {
        this.drop(unit, flip, due)
        started++
      }
    }
    this.flipping = unfinished

    if (started > 0) this.onFlaps?.(started)
    if (unfinished.length === 0) this.stop(true)
    else this.requestFrame()
  }

  /** A page in the background is not watched: the flip waits until it is looked at again. */
  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      cancelAnimationFrame(this.frame)
      this.frame = 0
    } else if (this.busy) {
      // No time has passed for the board while it was out of sight.
      this.lastFrame = null
      this.requestFrame()
    }
  }
}
