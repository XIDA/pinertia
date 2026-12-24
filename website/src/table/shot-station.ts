// "One millisecond changes the shot": the button, the slider, and the words beside the table.
import { find, inArea, isCalm, onHold, Slider, type Page, type Station } from './page.ts'
import { atNextPicture, inMs, PRESSES, SHOT_TABLE, shotWords } from './shot.ts'
import { ShotView } from './shot-view.ts'

/** So many shots lie between two pictures of a screen, 1 ms apart. */
const FAN = 17
/** The slider counts in steps of 0.1 ms. */
const TICKS = 10_000

export function shotStation({ stage, clock }: Page): Station {
  const shot = new ShotView(stage, find('shot-table'), true)
  const [go, hint, result] = [find('shot-go'), find('shot-hint'), find('shot-result')]
  const slider = new Slider('shot-press', (value) => inMs(value / TICKS))
  let picture = -1
  /** When the ball started, in ms. */
  let started = 0
  /** The moment of a press whose finger is still down. */
  let pressed: number | undefined

  /** All shots between the two pictures around this moment. They stay while the press stays between them. */
  const fan = (moment: number): void => {
    const now = Math.ceil(moment * 60 - 1e-9) - 1
    if (now === picture) return
    picture = now
    let i = 0
    clock.work((isLate) => {
      do {
        if (now !== picture) return true
        shot.line(`fan ${i}`, shot.table.shot(Math.round((now / 60 + i / 1000) * 1e6) / 1e6), 'fan')
      } while (++i < FAN && !isLate())
      return i === FAN
    })
  }
  const show = (moment: number, before = ''): void => {
    const { table } = shot
    const [own, later, next] = [table.shot(moment), table.shot(moment + 0.001), table.shot(atNextPicture(moment))]
    shot.line('own', own, 'own')
    shot.line('next', next, 'next')
    // A reader for the screen says it after a press, but not for each step of the slider, which says its own value.
    result.ariaLive = before ? 'polite' : 'off'
    result.textContent = before + shotWords(own, later, next)
    fan(moment)
  }
  const wait = (): void => {
    go.textContent = 'Roll the ball'
    hint.textContent = 'Then press again when the ball is on the flipper.'
  }
  shot.onEnd = wait
  onHold(go, (on, event) => {
    if (on) {
      const since = clock.since(event)
      if (shot.time === null || shot.isPressed) {
        shot.start(since)
        started = event.timeStamp
        go.textContent = 'Flip!'
        hint.textContent = 'Now, when the ball is on the flipper.'
        return
      }
      pressed = shot.flip(since)
      // When the page had to wait, the ball waited, too. Then the visitor cannot know when to press.
      if (Math.abs((event.timeStamp - started) / 1000 - pressed) < 0.001) return
      pressed = undefined
      shot.stop()
      wait()
      result.ariaLive = 'polite'
      result.textContent = 'The page stood still for a moment, so this try does not count.'
    } else if (event.type === 'pointercancel' && pressed === undefined) {
      // The finger only wanted to scroll. But one that has made the shot may slide away.
      shot.stop()
      wait()
    } else if (pressed !== undefined) {
      const moment = pressed
      pressed = undefined
      const { first, last } = PRESSES
      // The slider cannot show a press that is far too early or too late, so it says only this.
      slider.set(Math.round(moment * TICKS), moment < first ? `before ${inMs(first)}` : moment > last ? `after ${inMs(last)}` : inMs(moment))
      show(moment, `You pressed after ${inMs(moment)}. `)
      wait()
    }
  })
  slider.on(
    (value) => {
      // The slider takes the place of a try that still runs.
      if (shot.time !== null) shot.stop()
      wait()
      show(value / TICKS)
    },
    (value) => {
      if (isCalm.matches) return
      shot.replay(value / TICKS)
      clock.wake()
    },
  )
  slider.set(PRESSES.normal * TICKS)
  if (isCalm.matches) fan(PRESSES.normal)
  return {
    part: shot,
    corner: inArea(SHOT_TABLE),
    show: () => shot.replay(PRESSES.normal),
  }
}
