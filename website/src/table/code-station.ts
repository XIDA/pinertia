// "A flipper is plain data": three sliders change the numbers in the code, and the ball flies another way.
import { find, inArea, isCalm, Slider, type Page, type Station } from './page.ts'
import { NORMAL, PRESSES, SHOT_TABLE } from './shot.ts'
import { ShotView } from './shot-view.ts'

export function codeStation({ stage, clock }: Page): Station {
  const code = new ShotView(stage, find('code-table'), false)
  const sliders = {
    tipSpeed: new Slider('slide-speed', (value) => `${value} m/s`),
    end: new Slider('slide-end', (value) => `${value}°`),
    bounce: new Slider('slide-bounce', String),
  }
  /** The picture has not all changes yet. */
  let isLate = false
  const draw = (): void => {
    if (!isLate) return
    isLate = false
    code.change({ tipSpeed: sliders.tipSpeed.value, end: sliders.end.value, bounce: sliders.bounce.value })
    code.line('own', code.table.shot(PRESSES.normal), 'own')
    clock.wake()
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
        const speed = sliders.tipSpeed.value
        for (const [name, value] of Object.entries({ speed, end: sliders.end.value, bounce: sliders.bounce.value })) find(`code-${name}`).textContent = String(value)
        // A finger may move the slider more often than a picture is drawn.
        if (!isLate) clock.work(() => (draw(), true))
        isLate = true
      },
      () => isCalm.matches || shoot(),
    )
  }
  find('code-go').addEventListener('click', shoot)
  return { part: code, corner: inArea(SHOT_TABLE), show: shoot }
}
