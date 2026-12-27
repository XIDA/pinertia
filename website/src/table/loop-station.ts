// "Start too low, and the ball falls out of the loop": a slider for the start of the ball, and a button that lets it go.
import { pointsOf } from './lines.ts'
import { fromSide, LOOP_AREA, loopWords, type LoopTable } from './loop.ts'
import { LoopView } from './loop-view.ts'
import { find, inArea, say, Show, Slider, tapOn, type Page, type Station } from './page.ts'
import { words } from './words.ts'

/** The page makes it before the station, in a piece of work of its own. */
export { LoopTable } from './loop.ts'

/** From this height, the ball falls out of the loop. From the one that stands in the page, it gets around. Chosen. */
const LOW = 140

export function loopStation(page: Page, table: LoopTable): Station {
  const { stage, clock } = page
  const view = new LoopView(stage, find('loop-table'), table)
  const slider = new Slider('loop-slider', (mm) => words.t('table.mm', { mm }))
  const [result, way, mark] = [find('loop-result'), find('loop-way'), find('loop-mark')]
  const heights = [LOW, slider.value]
  const show = new Show('loop')
  const put = (): void => {
    const one = view.put(slider.value)
    const height = slider.value
    say(result, show.isChosen ? words.tell(loopWords(height, one)) : words.t(one.isAround ? 'table.loop.showAround' : 'table.loop.showFalls', { height }))
    // The flat drawing takes over when the canvas is lost.
    way.setAttribute('points', pointsOf(one.way.map(fromSide)))
    mark.style.visibility = one.leaves ? '' : 'hidden'
    clock.wake()
  }
  const run = (): void => {
    view.run(!show.isChosen)
    clock.wake()
  }
  put()
  slider.on(
    () => {
      show.isChosen = true
      result.ariaLive = 'off'
      put()
    },
    // After a drag, the ball rolls by itself. Somebody who goes step by step with the keys wants to look.
    (_, isDragged) => {
      if (isDragged && !page.isStill) run()
    },
  )
  tapOn([find('loop-go'), view.element], () => {
    show.isChosen = true
    // The slider says its own value, so a reader for the screen says the words only here.
    result.ariaLive = 'polite'
    put()
    run()
  })
  return {
    part: view,
    main: find('loop-go'),
    game: () => view.game,
    corner: inArea(LOOP_AREA),
    next: () => {
      const height = show.next(heights)
      if (height !== undefined) {
        slider.set(height)
        put()
      }
      run()
    },
  }
}
