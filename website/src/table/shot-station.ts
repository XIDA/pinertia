// "One millisecond changes the shot": the button, the slider, and the words beside the table.
import type { Sentence } from '../words.ts'
import { find, inArea, onHold, say, Show, Slider, type Page, type Station } from './page.ts'
import { atNextFrame, inMs, PRESSES, resultOf, SHOT_TABLE, shotWords, SHOW } from './shot.ts'
import { ShotView } from './shot-view.ts'
import { words } from './words.ts'

/** So many shots lie between two frames of a screen, 1 ms apart. */
const FAN = 17
/** The slider counts in steps of 0.1 ms. */
const TICKS = 10_000

export function shotStation(page: Page): Station {
  const { stage, clock } = page
  const view = new ShotView(stage, find('shot-table'), true)
  const [go, hint, result] = [find('shot-go'), find('shot-hint'), find('shot-result')]
  const slider = new Slider('shot-press', (value) => words.t('table.ms', { ms: inMs(value / TICKS) }))
  const show = new Show('shot')
  /** The press that one sees, in seconds after the start. The slider shows it only to 0.1 ms. */
  let moment: number = PRESSES.normal
  let frame = -1
  /** A ball of the visitor rolls since this time in ms. */
  let started: number | undefined
  /** The moment of a press whose finger is still down. */
  let pressed: number | undefined
  /** The one who has pressed then. It may be another one than the one who has rolled the ball. */
  let hand: unknown
  /** A finger is down that wants to roll a ball, or only to scroll. */
  let isUnsure = false

  /** All shots between the two frames around this moment. They stay while the press stays between them. */
  const fan = (moment: number): void => {
    const now = Math.ceil(moment * 60 - 1e-9) - 1
    if (now === frame) return
    frame = now
    let i = 0
    clock.work((isLate) => {
      do {
        if (now !== frame) return true
        view.line(`fan ${i}`, view.table.shot(Math.round((now / 60 + i / 1000) * 1e6) / 1e6).way, 'fan')
      } while (++i < FAN && !isLate())
      return i === FAN
    })
  }
  /** Shows this press, with these words before the others if somebody made it. */
  const put = (press: number, before: readonly Sentence[] = []): void => {
    moment = press
    const { table } = view
    const [own, later, next] = [table.shot(press), table.shot(press + 0.001), table.shot(atNextFrame(press))]
    view.own(own)
    view.line('next', next.way, 'next')
    // A reader for the screen says it after a press, but not for each step of the slider, which says its own value.
    result.ariaLive = before.length > 0 ? 'polite' : 'off'
    say(result, words.tell(before.length > 0 || show.isChosen ? [...before, ...shotWords(own, later, next)] : resultOf(own)))
    fan(press)
  }
  /** The ball that one sees now does not wait for the visitor. */
  const wait = (): void => {
    started = pressed = undefined
    say(go, words.t('table.shot.roll'))
    say(hint, words.t('table.shot.then'))
  }
  /** No ball rolls any more, and the last try does not count. */
  const stop = (): void => {
    view.stop()
    wait()
    put(moment)
  }
  view.onEnd = () => {
    // A press counts when the finger goes up, also after the end.
    if (started === undefined || pressed !== undefined) return
    stop()
    result.ariaLive = 'polite'
    say(result, words.t('table.shot.none'))
  }

  const roll = (event: Event): void => {
    view.start(clock.since(event))
    started = event.timeStamp
    pressed = undefined
    say(go, words.t('table.shot.flip'))
    say(hint, words.t('table.shot.now'))
    result.ariaLive = 'off'
    say(result, words.t('table.shot.last'))
  }
  const flip = (event: Event, started: number): void => {
    pressed = view.flip(clock.since(event))
    // When the page had to wait, the ball waited, too. Then the visitor cannot know when to press.
    if (Math.abs((event.timeStamp - started) / 1000 - pressed) < 0.001) return
    stop()
    result.ariaLive = 'polite'
    say(result, words.t('table.shot.stood'))
  }
  const count = (press: number): void => {
    const { first, last } = PRESSES
    // The slider cannot show a press that is far too early or too late. The words say so, and then the show goes on.
    show.isChosen = press >= first && press <= last
    slider.set(Math.round(press * TICKS), press < first ? words.t('table.under', { ms: inMs(first) }) : press > last ? words.t('table.over', { ms: inMs(last) }) : words.t('table.ms', { ms: inMs(press) }))
    put(press, [{ key: 'table.shot.pressed', values: { ms: inMs(press) } }])
    // The ball still flies. The button says already what comes next.
    wait()
  }
  /** The first press rolls a ball of the visitor, and the second one is for the flipper. What moved by itself before never counts. */
  const press = (on: boolean, event: Event, who: unknown): void => {
    // As long as somebody holds the flipper up, nobody else counts.
    if (pressed !== undefined && (on || who !== hand)) return
    if (on && started !== undefined) {
      hand = who
      return flip(event, started)
    }
    // Only the second press needs its exact time. So the first one of a finger or a pen waits until it is sure that it is no swipe.
    const wasUnsure = isUnsure
    isUnsure = on && event.type === 'pointerdown' && (event as PointerEvent).pointerType !== 'mouse'
    if (on ? !isUnsure : wasUnsure && event.type === 'pointerup') return roll(event)
    if (on || pressed === undefined) return
    if (event.type === 'pointercancel') stop()
    else count(pressed)
  }
  for (const one of [go, view.element]) onHold(one, (on, event) => press(on, event, one))
  slider.on(
    (value) => {
      // The slider takes the place of what still runs.
      view.stop()
      wait()
      show.isChosen = true
      put(value / TICKS)
    },
    (_, isDragged) => {
      if (!isDragged || page.isStill) return
      view.replay(moment)
      clock.wake()
    },
  )
  slider.set(PRESSES.normal * TICKS)
  if (page.isStill) fan(PRESSES.normal)
  return {
    part: view,
    main: go,
    game: () => view.game,
    corner: inArea(SHOT_TABLE),
    next: () => {
      // Somebody still holds the flipper. Their shot counts first.
      if (pressed !== undefined) return
      const press = show.next(SHOW)
      if (press !== undefined) {
        slider.set(press * TICKS)
        put(press)
      }
      view.replay(moment, 0)
      clock.wake()
    },
    stop: () => {
      if (started !== undefined) stop()
    },
    press: (_, on, event, who) => press(on, event, who),
  }
}
