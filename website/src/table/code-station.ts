// "A flipper is plain data": three sliders change the numbers in the code, and the ball flies another way.
import { find, inArea, isHeld, Slider, tapOn, type Page, type Station } from './page.ts'
import { NORMAL, PRESSES, SHOT_TABLE } from './shot.ts'
import { ShotView } from './shot-view.ts'

/** Nobody has touched it yet: its rounds go through these lengths. */
const SHOW = [NORMAL.length, 60, 85] as const

export function codeStation(page: Page): Station {
  const { stage, clock } = page
  const code = new ShotView(stage, find('code-table'), false)
  const sliders = {
    tipSpeed: new Slider('slide-tipSpeed', (value) => `${value} m/s`),
    end: new Slider('slide-end', (value) => `${value}°`),
    length: new Slider('slide-length', (value) => `${value} mm`),
  }
  let rounds = 0
  let isChosen = false
  /** The picture has not all changes yet. */
  let isLate = false
  const draw = (): void => {
    if (!isLate) return
    isLate = false
    code.change({ tipSpeed: sliders.tipSpeed.value, end: sliders.end.value, length: sliders.length.value })
    code.own(code.table.shot(PRESSES.normal))
    clock.wake()
  }
  /** Puts the numbers of the sliders into the code, and then into the picture. */
  const change = (): void => {
    for (const [name, slider] of Object.entries(sliders)) find(`code-${name}`).textContent = String(slider.value)
    // A finger may move the slider more often than a picture is drawn.
    if (!isLate) clock.work(() => (draw(), true))
    isLate = true
  }
  const shoot = (): void => {
    draw()
    code.replay(PRESSES.normal)
    clock.wake()
  }
  for (const [name, slider] of Object.entries(sliders)) {
    slider.set(NORMAL[name as keyof typeof NORMAL])
    slider.on(
      () => {
        isChosen = true
        change()
      },
      (_, isDragged) => {
        if (isDragged && !page.isStill) shoot()
      },
    )
  }
  tapOn([find('code-go'), code.element], shoot)
  return {
    part: code,
    corner: inArea(SHOT_TABLE),
    next: () => {
      if (!isChosen && !isHeld('code')) {
        sliders.length.set(SHOW[rounds++ % SHOW.length]!)
        change()
      }
      shoot()
    },
  }
}
