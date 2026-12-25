// "Start too low, and the ball falls out of the loop": a slider for the start of the ball, and a button that lets it go.
import { pointsOf } from './lines.ts'
import { fromSide, LOOP_AREA, loopWords, type LoopTable } from './loop.ts'
import { LoopView } from './loop-view.ts'
import { find, inArea, isCalm, Slider, type Page, type Station } from './page.ts'

export function loopStation({ stage, clock }: Page, table: LoopTable): Station {
  const view = new LoopView(stage, find('loop-table'), table)
  const slider = new Slider('loop-slider', (value) => `${value} mm`)
  const [result, way, mark] = [find('loop-result'), find('loop-way'), find('loop-mark')]
  const put = (): void => {
    const one = view.put(slider.value)
    result.textContent = loopWords(slider.value, one)
    // The flat drawing takes over when the canvas is lost.
    way.setAttribute('points', pointsOf(one.way.map(fromSide)))
    mark.style.visibility = one.leaves ? '' : 'hidden'
    clock.wake()
  }
  const run = (): void => {
    view.run()
    clock.wake()
  }
  put()
  slider.on(
    () => {
      result.ariaLive = 'off'
      put()
    },
    // After a drag, the ball rolls by itself. Somebody who goes step by step with the keys wants to look.
    (_, isDragged) => {
      if (isDragged && !isCalm.matches) run()
    },
  )
  find('loop-go').addEventListener('click', () => {
    // The slider says its own value, so a reader for the screen says the words only here. For that, they are written once more.
    result.ariaLive = 'polite'
    result.textContent = result.textContent
    run()
  })
  return { part: view, corner: inArea(LOOP_AREA), show: run }
}
