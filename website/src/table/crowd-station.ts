// "Most of each frame is left for your game": buttons for more balls and for a pile, and a ruler that is as long as one frame.
import { COARSE, CROWD_TABLE, crowdWords, endWords, FRAME, ownTick, SHOWN, TEN } from './crowd.ts'
import { CrowdView } from './crowd-view.ts'
import { find, inArea, onHold, say, Show, tapOn, type Page, type Station } from './page.ts'
import { words } from './words.ts'

/** A button that is held brings ten more balls after so many seconds, and the show after so many. The balls of a visitor move for so many seconds after a press, and for so many while nothing else moves on the page. All chosen. */
const [AGAIN, EVERY, STAYS, SHORT] = [0.25, 3, 30, 3]
/** A new number each half a second, in seconds. One can read no faster. */
const SAYS = 0.5
/** After the end of a try, a press for more balls does nothing for so many ms. Else the next one of many fast presses would take the result away before somebody has read it. Chosen. */
const READS = 1200

/** `tick` is the step of the clock in ms. */
export function crowdStation(page: Page, tick = ownTick()): Station {
  const { stage, clock } = page
  const view = new CrowdView(stage, find('balls-table'))
  const [go, pile, back, result, ruler] = [find('balls-go'), find('balls-pile'), find('balls-back'), find('balls-result'), find('balls-ruler')]
  const show = new Show('balls')
  /** The try is over, until somebody starts another one. */
  let isEnded = false
  /** It has just ended, and somebody may still press for more. */
  let isReading: ReturnType<typeof setTimeout> | undefined
  /** Seconds since the last number, and since the show has brought balls. */
  let [unsaid, waited] = [0, 0]
  /** The show stops at so many balls. */
  let most: number = SHOWN
  /** Somebody has pressed something, so a reader for the screen says the next number, but only this one. */
  let isAsked = false
  /** The page has named so many balls. */
  let named = 0
  /** A hand holds the button, and the last balls came before so many seconds. */
  let held: number | undefined

  /** The ruler shows the last second, whatever has changed in it. The words speak only of the balls that are there now. */
  const measure = (): void => {
    const { whole, slowest } = view.cost
    for (const [name, ms] of [['--mean', whole], ['--slowest', Math.max(whole, slowest)]] as const)
      ruler.style.setProperty(name, String(tick > COARSE ? 0 : Math.min(1, ms / FRAME)))
  }
  const tell = (): void => {
    const { mean } = view.cost
    unsaid = 0
    named = view.crowd.balls
    measure()
    // While a hand holds the button, the next number comes at once.
    const isNow = isAsked && held === undefined && mean !== undefined
    result.ariaLive = isNow ? 'polite' : 'off'
    if (isNow) isAsked = false
    say(result, words.tell(crowdWords(named, mean, tick)))
  }
  const run = (): void => {
    view.left = page.isStill ? SHORT : STAYS
    clock.wake()
  }
  /** The try goes on, or another one begins. The button speaks of its balls again. */
  const goOn = (): void => {
    isEnded = false
    clearTimeout(isReading)
    isReading = undefined
    say(go, words.t('table.balls.add'))
  }
  const reset = (): void => {
    goOn()
    waited = 0
    view.reset()
    tell()
  }
  /** Everything on the table stands at once, and the page goes on. */
  const end = (reason: 'half' | 'late' | 'slow'): void => {
    isEnded = true
    isAsked = false
    isReading = setTimeout(() => (isReading = undefined), READS)
    held = undefined
    view.left = 0
    if (!show.isChosen) most = TEN
    measure()
    say(go, words.t('table.balls.again'))
    result.ariaLive = show.isChosen ? 'polite' : 'off'
    say(result, words.tell(endWords(reason, view.crowd.balls, !view.crowd.isKicking)))
  }
  /** What somebody does here is theirs: the show is over, and their balls stay. */
  const act = <T extends unknown[]>(change: (...values: T) => void) => (...values: T): void => {
    show.isChosen = isAsked = true
    change(...values)
    run()
  }
  const add = act((at?: readonly [number, number]) => (isEnded ? reset() : view.add(at)))
  const more = (at?: readonly [number, number]): void => {
    if (isReading === undefined) add(at)
  }
  view.onFrame = (seconds) => {
    unsaid += seconds
    // A clock that is too coarse knows nothing of the steps. The frames that come late are still seen.
    const reason = (tick > COARSE ? undefined : view.cost.tooMuch) ?? (view.isSlow ? 'slow' : undefined)
    if (reason) return end(reason)
    if (held !== undefined && (held += seconds) >= AGAIN) {
      held = 0
      more()
    }
    // Right after new balls there is no time yet, but it comes soon.
    if (view.crowd.balls !== named || (unsaid >= SAYS && view.cost.mean !== undefined)) tell()
    if (show.isChosen) return
    waited += seconds
    if (waited < EVERY) return
    waited = 0
    if (view.crowd.balls >= most) view.left = 0
    else view.add()
  }

  /* The button brings ten balls, and ten more again and again while somebody holds it and sees the table. A finger may still want to scroll, so it counts after a moment, or when it goes up. */
  let sure: ReturnType<typeof setTimeout> | undefined
  /** A finger is on the button, and nothing has come of it yet. */
  let isOpen = false
  /** What was there before it, so that a swipe can take back what it began. */
  let before = { wanted: 0, left: 0, isChosen: false }
  const hold = (): void => {
    isOpen = false
    page.ask(view)
    held = 0
    more()
  }
  const letGo = (): void => {
    clearTimeout(sure)
    isOpen = false
    held = undefined
  }
  onHold(go, (on, event) => {
    if (on) {
      if (event.type !== 'pointerdown' || (event as PointerEvent).pointerType === 'mouse') return hold()
      before = { wanted: view.crowd.wanted, left: view.left, isChosen: show.isChosen }
      isOpen = true
      // Nobody can take back a new try, so it waits until the finger goes up.
      if (!isEnded) sure = setTimeout(hold, AGAIN * 1000)
      return
    }
    const isTap = isOpen && event.type === 'pointerup'
    const isBegun = held !== undefined
    letGo()
    if (isTap) more()
    // The finger scrolls now.
    if (event.type !== 'pointercancel' || !isBegun) return
    view.back(before.wanted)
    view.left = before.left
    show.isChosen = before.isChosen
    isAsked = false
    tell()
    clock.wake()
  })
  view.element.addEventListener('click', (event) => more(view.placeOf(event)))
  tapOn([pile], act(() => {
    // The same balls go on, also after the end of a try.
    goOn()
    view.kick(!view.crowd.isKicking)
    say(pile, words.t(view.crowd.isKicking ? 'table.balls.pile' : 'table.balls.kick'))
  }))
  tapOn([back], act(reset))
  reset()
  return {
    part: view,
    main: go,
    game: () => view.game,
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
