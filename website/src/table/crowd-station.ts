// "Most of each frame is left for your game": buttons for more balls and for a pile, and a ruler that is as long as one frame.
import { crowdWords, CROWD_TABLE, endWords, FRAME, SHOWN, TEN } from './crowd.ts'
import { CrowdView } from './crowd-view.ts'
import { find, inArea, onHold, say, Show, tapOn, type Page, type Station } from './page.ts'

/** A button that is held brings ten more balls after so many ms, and the show after so many seconds. The balls of a visitor move for so many seconds after a press, and for so many while nothing else moves on the page. All chosen. */
const [AGAIN, EVERY, STAYS, SHORT] = [250, 3, 30, 3]
/** A new number each half a second, in seconds. One can read no faster. */
const SAYS = 0.5

export function crowdStation(page: Page): Station {
  const { stage, clock } = page
  const view = new CrowdView(stage, find('balls-table'))
  const [go, pile, back, result, ruler] = [find('balls-go'), find('balls-pile'), find('balls-back'), find('balls-result'), find('balls-ruler')]
  const show = new Show('balls')
  /** The try is over, until somebody starts another one. */
  let isEnded = false
  /** Seconds since the last number, and since the show has brought balls. */
  let [unsaid, waited] = [0, 0]
  /** The show stops at so many balls. */
  let most: number = SHOWN

  const tell = (): void => {
    const { cost, crowd } = view
    unsaid = 0
    const { mean = 0, slowest } = cost
    ruler.style.setProperty('--mean', String(Math.min(1, mean / FRAME)))
    ruler.style.setProperty('--slowest', String(Math.min(1, slowest / FRAME)))
    if (!isEnded) say(result, crowdWords(crowd.balls, cost.mean))
  }
  const run = (): void => {
    view.left = page.isStill ? SHORT : STAYS
    clock.wake()
  }
  const reset = (): void => {
    isEnded = false
    waited = 0
    view.reset()
    say(go, 'Add 10 balls')
    result.ariaLive = 'off'
    tell()
  }
  /** Everything on the table stands at once, and the page goes on. */
  const end = (): void => {
    isEnded = true
    view.left = 0
    if (!show.isChosen) most = TEN
    tell()
    say(go, 'Start again')
    // Now, a reader for the screen says it.
    result.ariaLive = 'polite'
    const { balls, isKicking } = view.crowd
    say(result, view.isSlow ? `With ${balls} balls, this device draws fewer than 20 frames in a second. So the try ends here.` : endWords(balls, !isKicking))
  }
  view.onFrame = (seconds) => {
    unsaid += seconds
    if (view.cost.isTooMuch || view.isSlow) return end()
    if (unsaid >= SAYS) tell()
    if (show.isChosen) return
    waited += seconds
    if (waited < EVERY) return
    waited = 0
    if (view.crowd.balls >= most) view.left = 0
    else view.add()
  }
  /** What somebody does here is theirs: the show is over, and their balls stay. */
  const act = (change: () => void) => (): void => {
    show.isChosen = true
    change()
    run()
  }
  const more = (at?: readonly [number, number]): void => (isEnded ? reset() : view.add(at))

  /* The button brings ten balls, and ten more again and again while somebody holds it. A finger may still want to scroll, so it counts after a moment, or when it goes up. */
  let holds: ReturnType<typeof setTimeout> | undefined
  let isUnsure = false
  const again = (): void => {
    act(more)()
    holds = setTimeout(() => !isEnded && again(), AGAIN)
  }
  onHold(go, (on, event) => {
    clearTimeout(holds)
    if (on) {
      isUnsure = event.type === 'pointerdown' && (event as PointerEvent).pointerType !== 'mouse'
      if (!isUnsure) return again()
      holds = setTimeout(() => {
        isUnsure = false
        again()
      }, AGAIN)
    } else if (isUnsure && event.type === 'pointerup') act(more)()
  })
  view.element.addEventListener('click', (event) => act(() => more(view.placeOf(event)))())
  tapOn([pile], act(() => {
    if (isEnded) reset()
    const { crowd } = view
    crowd.isKicking = !crowd.isKicking
    say(pile, crowd.isKicking ? 'Let them pile up' : 'Kick them up')
  }))
  tapOn([back], act(reset))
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
    stop: () => clearTimeout(holds),
  }
}
