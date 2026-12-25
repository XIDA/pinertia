// "Most of each frame is left for your game": buttons for more balls and for a pile, and a ruler that is as long as one frame.
import { CROWD_TABLE, crowdWords, endWords, FRAME, ownTick, SHOWN, TEN } from './crowd.ts'
import { CrowdView } from './crowd-view.ts'
import { find, inArea, onHold, say, Show, tapOn, type Page, type Station } from './page.ts'

/** A button that is held brings ten more balls after so many seconds, and the show after so many. The balls of a visitor move for so many seconds after a press, and for so many while nothing else moves on the page. All chosen. */
const [AGAIN, EVERY, STAYS, SHORT] = [0.25, 3, 30, 3]
/** A new number each half a second, in seconds. One can read no faster. */
const SAYS = 0.5
/** After the end of a try, a press for more balls does nothing for so many ms. Else the next one of many fast presses would take the result away before somebody has read it. Chosen. */
const READS = 1200

export function crowdStation(page: Page): Station {
  const { stage, clock } = page
  const view = new CrowdView(stage, find('balls-table'))
  const [go, pile, back, result, ruler] = [find('balls-go'), find('balls-pile'), find('balls-back'), find('balls-result'), find('balls-ruler')]
  const show = new Show('balls')
  /** The try is over, until somebody starts another one. */
  let isEnded = false
  /** It has just ended, and somebody may still press for more. */
  let isJustEnded = false
  /** Seconds since the last number, and since the show has brought balls. */
  let [unsaid, waited] = [0, 0]
  /** The show stops at so many balls. */
  let most: number = SHOWN
  /** Somebody has pressed something, so a reader for the screen says the next number, but only this one. */
  let isAsked = false
  /** A hand holds the button, and the last balls came before so many seconds. */
  let held: number | undefined

  const measure = (mean: number): void => {
    ruler.style.setProperty('--mean', String(Math.min(1, mean / FRAME)))
    ruler.style.setProperty('--slowest', String(Math.min(1, Math.max(mean, view.cost.slowest) / FRAME)))
  }
  const tell = (): void => {
    const { mean } = view.cost
    unsaid = 0
    if (mean !== undefined) measure(mean)
    result.ariaLive = isAsked && mean !== undefined ? 'polite' : 'off'
    if (mean !== undefined) isAsked = false
    say(result, crowdWords(view.crowd.balls, mean, ownTick()))
  }
  const run = (): void => {
    view.left = page.isStill ? SHORT : STAYS
    clock.wake()
  }
  const reset = (): void => {
    isEnded = false
    waited = 0
    view.reset()
    measure(0)
    say(go, 'Add 10 balls')
    tell()
  }
  /** Everything on the table stands at once, and the page goes on. */
  const end = (reason: 'half' | 'late' | 'slow'): void => {
    isEnded = isJustEnded = true
    setTimeout(() => (isJustEnded = false), READS)
    held = undefined
    view.left = 0
    if (!show.isChosen) most = TEN
    measure(view.cost.whole)
    say(go, 'Start again')
    result.ariaLive = show.isChosen ? 'polite' : 'off'
    say(result, endWords(reason, view.crowd.balls, !view.crowd.isKicking))
  }
  /** What somebody does here is theirs: the show is over, and their balls stay. */
  const act = <T extends unknown[]>(change: (...values: T) => void) => (...values: T): void => {
    show.isChosen = isAsked = true
    change(...values)
    run()
  }
  const add = act((at?: readonly [number, number]) => (isEnded ? reset() : view.add(at)))
  const more = (at?: readonly [number, number]): void => {
    if (!isJustEnded) add(at)
  }
  view.onFrame = (seconds) => {
    unsaid += seconds
    const reason = view.cost.tooMuch ?? (view.isSlow ? 'slow' : undefined)
    if (reason) return end(reason)
    if (held !== undefined && (held += seconds) >= AGAIN) {
      held = 0
      more()
    }
    // Right after new balls there is no number yet, but it comes soon.
    if (unsaid >= SAYS && (view.cost.mean !== undefined || unsaid >= 3 * SAYS)) tell()
    if (show.isChosen) return
    waited += seconds
    if (waited < EVERY) return
    waited = 0
    if (view.crowd.balls >= most) view.left = 0
    else view.add()
  }

  /* The button brings ten balls, and ten more again and again while somebody holds it and sees the table. A finger may still want to scroll, so it counts after a moment, or when it goes up. */
  let sure: ReturnType<typeof setTimeout> | undefined
  const hold = (): void => {
    sure = undefined
    page.ask(view)
    held = 0
    more()
  }
  const letGo = (): void => {
    clearTimeout(sure)
    sure = held = undefined
  }
  onHold(go, (on, event) => {
    if (on) {
      if (event.type === 'pointerdown' && (event as PointerEvent).pointerType !== 'mouse') sure = setTimeout(hold, AGAIN * 1000)
      else hold()
      return
    }
    const isTap = sure !== undefined && event.type === 'pointerup'
    letGo()
    // The finger scrolls now.
    if (event.type === 'pointercancel') view.crowd.forget()
    if (isTap) more()
  })
  view.element.addEventListener('click', (event) => more(view.placeOf(event)))
  tapOn([pile], act(() => {
    // The same balls go on, also after the end of a try. The button speaks of them.
    if (isEnded) say(go, 'Add 10 balls')
    isEnded = false
    view.kick(!view.crowd.isKicking)
    say(pile, view.crowd.isKicking ? 'Let them pile up' : 'Kick them up')
  }))
  tapOn([back], act(reset))
  reset()
  return {
    part: view,
    corner: inArea(CROWD_TABLE),
    next: () => {
      // The result of a visitor stays until they start again.
      if (show.isChosen && isEnded) return
      if (!show.isChosen) reset()
      run()
      // The show ends when it has shown all of its balls.
      if (!show.isChosen) view.left = Infinity
    },
    stop: letGo,
  }
}
