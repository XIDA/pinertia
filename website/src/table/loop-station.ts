// "Start too low, and the ball falls out of the loop": a slider for the start of the ball, and a button that lets it go.
import { pointsOf } from './lines.ts'
import { fromSide, LOOP_AREA, loopWords, type LoopTable } from './loop.ts'
import { LoopView } from './loop-view.ts'
import { find, inArea, isHeld, Slider, tapOn, type Page, type Station } from './page.ts'

/** Nobody has touched it yet: from the first height the ball falls, and from the second one, that of the page, it gets around. Chosen. */
const LOW = 170

export function loopStation(page: Page, table: LoopTable): Station {
  const { stage, clock } = page
  const view = new LoopView(stage, find('loop-table'), table)
  const slider = new Slider('loop-slider', (value) => `${value} mm`)
  const [result, way, mark] = [find('loop-result'), find('loop-way'), find('loop-mark')]
  const high = slider.value
  let rounds = 0
  let isChosen = false
  const put = (): void => {
    const one = view.put(slider.value)
    result.textContent = isChosen ? loopWords(slider.value, one) : `From ${slider.value} mm, the ball ${one.isAround ? 'gets around' : 'falls out of the loop'}.`
    // The flat drawing takes over when the canvas is lost.
    way.setAttribute('points', pointsOf(one.way.map(fromSide)))
    mark.style.visibility = one.leaves ? '' : 'hidden'
    clock.wake()
  }
  const run = (): void => {
    view.run(!isChosen)
    clock.wake()
  }
  put()
  slider.on(
    () => {
      isChosen = true
      result.ariaLive = 'off'
      put()
    },
    // After a drag, the ball rolls by itself. Somebody who goes step by step with the keys wants to look.
    (_, isDragged) => {
      if (isDragged && !page.isStill) run()
    },
  )
  tapOn([find('loop-go'), view.element], () => {
    isChosen = true
    // The slider says its own value, so a reader for the screen says the words only here.
    result.ariaLive = 'polite'
    put()
    run()
  })
  return {
    part: view,
    corner: inArea(LOOP_AREA),
    next: () => {
      if (!isChosen && !isHeld('loop')) {
        slider.set(rounds++ % 2 ? high : LOW)
        put()
      }
      run()
    },
  }
}
