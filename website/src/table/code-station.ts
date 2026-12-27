// "A flipper is plain data": three sliders change the numbers in the code, and the ball flies another way.
import { find, inArea, say, Show, Slider, tapOn, type Page, type Station } from './page.ts'
import { arrivalWords, NORMAL, PRESSES, SHOT_TABLE } from './shot.ts'
import { ShotView } from './shot-view.ts'
import { words } from './words.ts'

/** Nobody has touched it yet: its rounds go through these lengths. */
const LENGTHS = [NORMAL.length, 60, 85] as const

export function codeStation(page: Page): Station {
  const { stage, clock } = page
  const view = new ShotView(stage, find('code-table'), false)
  const result = find('code-result')
  const sliders = {
    tipSpeed: new Slider('slide-tipSpeed', (speed) => words.t('table.speed', { speed })),
    end: new Slider('slide-end', (angle) => words.t('table.angle', { angle })),
    length: new Slider('slide-length', (mm) => words.t('table.mm', { mm })),
  }
  const show = new Show('code')
  /** The picture has not all changes yet. */
  let isLate = false
  const draw = (): void => {
    if (!isLate) return
    isLate = false
    view.change({ tipSpeed: sliders.tipSpeed.value, end: sliders.end.value, length: sliders.length.value })
    const shot = view.table.shot(PRESSES.normal)
    view.own(shot)
    say(result, words.tell(arrivalWords(shot)))
    clock.wake()
  }
  /** Puts the numbers of the sliders into the code, and then into the picture. */
  const change = (): void => {
    for (const [name, slider] of Object.entries(sliders)) say(find(`code-${name}`), String(slider.value))
    // A finger may move the slider more often than a frame is drawn.
    if (!isLate) clock.work(() => (draw(), true))
    isLate = true
  }
  const shoot = (): void => {
    draw()
    view.replay(PRESSES.normal)
    clock.wake()
  }
  for (const [name, slider] of Object.entries(sliders)) {
    slider.set(NORMAL[name as keyof typeof NORMAL])
    slider.on(
      () => {
        show.isChosen = true
        change()
      },
      (_, isDragged) => {
        if (isDragged && !page.isStill) shoot()
      },
    )
  }
  tapOn([find('code-go'), view.element], () => {
    show.isChosen = true
    shoot()
  })
  return {
    part: view,
    main: find('code-go'),
    game: () => view.game,
    corner: inArea(SHOT_TABLE),
    next: () => {
      const length = show.next(LENGTHS)
      if (length !== undefined) {
        sliders.length.set(length)
        change()
      }
      shoot()
    },
  }
}
