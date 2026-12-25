// "One millisecond changes the shot": the button, the slider, and the words beside the table.
import { find, inArea, isHeld, onHold, Slider, type Page, type Station } from './page.ts'
import { atNextPicture, inMs, PRESSES, resultOf, SHOT_TABLE, shotWords, SHOW } from './shot.ts'
import { ShotView } from './shot-view.ts'

/** So many shots lie between two pictures of a screen, 1 ms apart. */
const FAN = 17
/** The slider counts in steps of 0.1 ms. */
const TICKS = 10_000

export function shotStation(page: Page): Station {
  const { stage, clock } = page
  const shot = new ShotView(stage, find('shot-table'), true)
  const [go, hint, result] = [find('shot-go'), find('shot-hint'), find('shot-result')]
  const slider = new Slider('shot-press', (value) => inMs(value / TICKS))
  let picture = -1
  let rounds = 0
  /** The visitor has chosen the moment, with a press or with the slider. */
  let isChosen = false
  /** When the ball of the visitor started, in ms. */
  let started = 0
  /** The moment of a press whose finger is still down. */
  let pressed: number | undefined
  /** A finger is down that wants to roll a ball, or only to scroll. */
  let isUnsure = false

  /** All shots between the two pictures around this moment. They stay while the press stays between them. */
  const fan = (moment: number): void => {
    const now = Math.ceil(moment * 60 - 1e-9) - 1
    if (now === picture) return
    picture = now
    let i = 0
    clock.work((isLate) => {
      do {
        if (now !== picture) return true
        shot.line(`fan ${i}`, shot.table.shot(Math.round((now / 60 + i / 1000) * 1e6) / 1e6).way, 'fan')
      } while (++i < FAN && !isLate())
      return i === FAN
    })
  }
  const show = (moment: number, before = ''): void => {
    const { table } = shot
    const [own, later, next] = [table.shot(moment), table.shot(moment + 0.001), table.shot(atNextPicture(moment))]
    shot.own(own)
    shot.line('next', next.way, 'next')
    // A reader for the screen says it after a press, but not for each step of the slider, which says its own value.
    result.ariaLive = before ? 'polite' : 'off'
    result.textContent = isChosen ? before + shotWords(own, later, next) : resultOf(own)
    fan(moment)
  }
  /** The ball that one sees now does not wait for the visitor. */
  const wait = (): void => {
    go.textContent = 'Try it'
    hint.textContent = 'Roll your own ball. Then press again when it is on the flipper.'
  }
  shot.onEnd = wait

  /** The first press rolls a ball of the visitor, and the second one is for the flipper. What moved by itself before never counts. */
  const press = (on: boolean, event: Event): void => {
    if (!on && event.type !== 'pointerup') isUnsure = false
    if (on || (isUnsure && event.type === 'pointerup')) {
      if (shot.time === null || shot.isPressed) {
        // Only the second press needs its exact time. So the first one of a finger waits until it is sure that it is no swipe.
        isUnsure = on && (event as PointerEvent).pointerType === 'touch'
        if (isUnsure) return
        shot.start(clock.since(event))
        started = event.timeStamp
        go.textContent = 'Flip!'
        hint.textContent = 'Now, when the ball is on the flipper.'
        return
      }
      pressed = shot.flip(clock.since(event))
      // When the page had to wait, the ball waited, too. Then the visitor cannot know when to press.
      if (Math.abs((event.timeStamp - started) / 1000 - pressed) < 0.001) return
      pressed = undefined
      shot.stop()
      wait()
      result.ariaLive = 'polite'
      result.textContent = 'The page stood still for a moment, so this try does not count.'
    } else if (pressed !== undefined) {
      const moment = pressed
      pressed = undefined
      isChosen = true
      const { first, last } = PRESSES
      // The slider cannot show a press that is far too early or too late, so it says only this.
      slider.set(Math.round(moment * TICKS), moment < first ? `before ${inMs(first)}` : moment > last ? `after ${inMs(last)}` : inMs(moment))
      show(moment, `You pressed after ${inMs(moment)}. `)
      wait()
    }
  }
  onHold(go, press)
  onHold(shot.element, press)
  slider.on(
    (value) => {
      // The slider takes the place of what still runs.
      shot.stop()
      wait()
      isChosen = true
      show(value / TICKS)
    },
    (value, isDragged) => {
      if (!isDragged || page.isStill) return
      shot.replay(value / TICKS)
      clock.wake()
    },
  )
  slider.set(PRESSES.normal * TICKS)
  if (page.isStill) fan(PRESSES.normal)
  return {
    part: shot,
    corner: inArea(SHOT_TABLE),
    next: () => {
      if (!isChosen && !isHeld('shot')) {
        const moment = SHOW[rounds++ % SHOW.length]!
        slider.set(moment * TICKS)
        show(moment)
      }
      shot.replay(slider.value / TICKS, 0)
      clock.wake()
    },
    press: (_, on, event) => press(on, event),
  }
}
