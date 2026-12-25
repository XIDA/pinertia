// "Go back, and the same game plays again": the time slider and the two flippers of the small table.
import { STEPS_PER_SECOND } from 'pinertia'
import type { Side } from './hero.ts'
import { Holds } from './holds.ts'
import { find, inArea, inWords, onHold, onSides, say, Slider, type Page, type Station } from './page.ts'
import { LENGTH, SIDES, TAPE_TABLE, type Tape } from './tape.ts'
import { TapeView } from './tape-view.ts'

/** Before anything has played again. */
const FIRST = 'Each step that plays again is compared with the first time, bit by bit.'
/** At this step, the show goes back to the start and plays the same again. */
const SHOWN = 2.4 * STEPS_PER_SECOND

/** `played` is a tape with a whole game on it. */
export function tapeStation(page: Page, played: Tape): Station {
  const { stage, clock } = page
  const view = new TapeView(stage, find('tape-table'), played)
  const { tape } = view
  const slider = new Slider('tape-slider', (value) => `${(value / STEPS_PER_SECOND).toFixed(2)} s`)
  const [go, result] = [find('tape-go'), find('tape-result')]
  const flippers = SIDES.map((side) => find(`tape-${side}`))
  /** The game that runs now is the one of the visitor. */
  let isOwn = false
  /** In this round, it shows how it goes back. */
  let isShow = false
  /** The visitor has pressed a flipper. From then on, each round is their game from the start to the end. */
  let isChosen = false
  /** The visitor wants to look at one moment. */
  let isStopped = false
  /** It was stopped together with everything else, in the middle of a game. */
  let isHalted = false
  const holds = new Holds()
  /** How everything was before a finger pressed a button on the page, as long as it is the only press since then. */
  let before: { readonly known: ReturnType<Tape['known']>; readonly isOwn: boolean; readonly isChosen: boolean; readonly isPlaying: boolean; readonly isShow: boolean; readonly back: number | undefined } | undefined

  const words = (): string => {
    const { now, end, again, same } = tape
    if (view.back !== undefined) return 'Back to the start, and the same again:'
    if (now === end && isOwn && now < LENGTH) return 'You changed the game. The new one is known only up to here.'
    return again > 0 ? `${inWords(again)} steps played again. ${same === again ? 'All of them' : inWords(same)} were the same in every bit.` : FIRST
  }
  const tell = (): void => {
    const { now } = tape
    slider.set(now)
    for (const button of flippers) button.setAttribute('aria-disabled', String(now >= LENGTH))
    say(go, view.isPlaying ? 'Stop' : now >= LENGTH ? 'Play again' : 'Play')
    say(result, words())
  }
  const play = (isPlaying: boolean): void => {
    view.isPlaying = isPlaying
    isStopped = !isPlaying
    isHalted = false
    tell()
    clock.wake()
  }
  view.onStep = () => {
    const { now, end } = tape
    if (isShow && now >= SHOWN) {
      isShow = false
      view.back = 0
    }
    if (now % 6 === 0 && now === end) view.drawWays()
    if (now % 12 === 0 || now >= LENGTH) tell()
    if (now < LENGTH) return
    view.drawWays()
    isOwn = false
    isStopped = false
  }
  /** Goes to another moment. What somebody holds belongs to the game that ends here. */
  const seek = (step: number): void => {
    isShow = false
    holds.clear()
    tape.letGo()
    view.seek(step)
  }
  /** Plays the whole game once more, and counts from the start. */
  const restart = (): void => {
    seek(0)
    tape.again = tape.same = 0
    play(true)
  }
  slider.onHold = (on) => {
    view.isHeld = on
    clock.wake()
  }
  slider.on(
    (value) => {
      seek(value)
      play(false)
    },
    // After a drag, the game goes on. Somebody who goes step by step with the keys wants to look.
    (_, isDragged) => play(isDragged && !page.isStill && tape.now < LENGTH),
  )
  go.addEventListener('click', () => {
    isShow = false
    if (tape.now >= LENGTH) restart()
    else play(!view.isPlaying)
  })
  const press = (side: Side, on: boolean, event: Event, who: unknown = 'key'): void => {
    const isFirst = holds.isFree
    if (tape.now >= LENGTH || !holds.set(side, on, who)) return
    if (on) {
      // A press counts from its first moment, so the table must move at once, also while everything else stands.
      page.ask(view)
      before = isFirst && who === 'button' ? { known: tape.known(), isOwn, isChosen, isPlaying: view.isPlaying, isShow, back: view.back } : undefined
      if (tape.now < tape.end) view.drawWays(view.rest)
      isOwn = isChosen = true
    }
    isShow = false
    view.back = undefined
    tape.press(side, on, view.isPlaying ? view.play.after(clock.since(event)) : 0)
    // Somebody may have stopped the game while the button was down.
    play(on || view.isPlaying)
  }
  SIDES.forEach((side, i) =>
    onHold(flippers[i]!, (on, event) => {
      // The finger only wanted to scroll, so the old game goes on. But if another hand has played, too, the new one stays.
      if (event.type !== 'pointercancel' || !before) return press(side, on, event, 'button')
      if (!holds.set(side, false, 'button')) return
      tape.return(before.known)
      ;({ isOwn, isChosen } = before)
      seek(tape.now)
      view.drawWays(isOwn ? undefined : '')
      isShow = before.isShow
      view.back = before.back
      play(before.isPlaying)
    }),
  )
  onSides(view.element, press)
  slider.set(0)
  tell()
  // Only now, it hears the keys.
  Object.assign(view.element, { tabIndex: 0, role: 'group', ariaLabel: 'The table. A and D, or the arrow keys, move its flippers, and the space bar moves both.' })
  return {
    part: view,
    corner: inArea(TAPE_TABLE),
    next: () => {
      if (isStopped) return
      if (isHalted) return play(true)
      restart()
      isShow = !isChosen
    },
    stop: () => {
      if (!view.isPlaying) return
      view.isPlaying = false
      isHalted = true
      tell()
    },
    press,
  }
}
