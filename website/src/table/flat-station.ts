// "Leave out the third number, and it is 2D": a button for one more ball, and a switch between the two worlds that play it.
import { FLAT_TABLE, flatWords } from './flat.ts'
import { FlatView } from './flat-view.ts'
import { find, inArea, say, tapOn, type Page, type Station } from './page.ts'
import { words } from './words.ts'

/** A round of the show has so many balls, one after each `EVERY` seconds, and the table sinks in the first round, after so many seconds. The result says a new number after each `SAYS` seconds. All chosen. */
const [BALLS, EVERY, SINKS, SAYS] = [16, 0.35, 2.6, 0.5]
/** The share of the width between two balls of the show: the golden one, so that no place comes twice. */
const GOLDEN = 0.6180339887

export function flatStation(page: Page): Station {
  const { stage, clock } = page
  const view = new FlatView(stage, find('flat-table'))
  const { table } = view
  const [area, go, result] = [find('flat'), find('flat-go'), find('flat-result')]
  /** What is only in 3D, in the code. */
  const extras = area.querySelectorAll('s')
  const choices = [find<HTMLInputElement>('flat-3d'), find<HTMLInputElement>('flat-2d')] as const
  /** The balls of the show that are still to come, and the seconds until the next one. */
  let [left, next] = [0, 0]
  let shown = 0
  /** Seconds until the table sinks by itself. There is none if it lies already, or if somebody has chosen. */
  let sinks = page.isStill ? undefined : SINKS
  let unsaid = 0
  /** The visitor has dropped a ball that still falls. */
  let isAsked = false

  const tell = (): void => {
    unsaid = 0
    say(result, words.tell(flatWords(table)))
  }
  const turn = (is2D: boolean, isDone = false): void => {
    view.turn(is2D, isDone)
    choices.forEach((choice, i) => (choice.checked = is2D === (i === 1)))
    // In the code, the same numbers go away or come back.
    area.toggleAttribute('data-solid', !is2D)
    for (const extra of extras) extra.setAttribute('aria-hidden', String(is2D))
  }
  view.onFrame = (seconds) => {
    if (sinks !== undefined && !page.isStill && (sinks -= seconds) <= 0) {
      sinks = undefined
      turn(true)
    }
    next -= seconds
    if (left > 0 && next <= 0) {
      next += EVERY
      left--
      table.drop(FLAT_TABLE.right * ((++shown * GOLDEN) % 1))
    }
    view.isWaiting = left > 0
    const isOver = left === 0 && table.flat.balls.length === 0
    // The number changes all the time. A reader for the screen says only the last one, after a ball of the visitor.
    if (isOver && isAsked) result.ariaLive = 'polite'
    if ((unsaid += seconds) >= SAYS || isOver) tell()
    if (isOver) isAsked = false
  }
  const drop = (x: number): void => {
    result.ariaLive = 'off'
    isAsked = true
    table.drop(x)
    clock.wake()
  }
  tapOn([go], () => drop(FLAT_TABLE.right * ((++shown * GOLDEN) % 1)))
  view.element.addEventListener('click', ({ clientX }) => {
    const { left: from, width } = view.element.getBoundingClientRect()
    drop(FLAT_TABLE.left + ((clientX - from) / width) * (FLAT_TABLE.right - FLAT_TABLE.left))
  })
  choices.forEach((choice, i) => {
    // Also a press on the one that is chosen already: it stays.
    choice.addEventListener('click', () => (sinks = undefined))
    choice.addEventListener('change', () => {
      sinks = undefined
      turn(i === 1, page.isStill)
      clock.wake()
    })
  })
  turn(page.isStill, true)
  // The number in the page belongs to the three balls of its drawing.
  tell()
  return {
    part: view,
    main: go,
    game: () => view.game,
    corner: inArea(FLAT_TABLE),
    next: () => {
      result.ariaLive = 'off'
      ;[left, next] = [BALLS, 0]
      view.isWaiting = true
      clock.wake()
    },
    // Only what somebody asks for goes on.
    stop: () => {
      left = 0
      view.isWaiting = false
      // Not between the two worlds, and with the last number.
      turn(view.is2D, true)
      tell()
    },
  }
}
