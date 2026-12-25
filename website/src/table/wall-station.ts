// "A wall of 0.1 mm stops a ball at 300 m/s": one flight, shown slowly, and a thousand of them.
import { find, isHeld, Slider, tapOn, type Page, type Station } from './page.ts'
import { firstSpeed, ManyShots, manyWords, shortWordsOf, SPEEDS, START, wordsOf, type OneShot } from './thin.ts'
import { thinSize, ThinView } from './thin-view.ts'

/** The height of the lane in mm. Its width goes with the window. */
const HEIGHT = 130
const MANY = 1000

export function wallStation(page: Page): Station {
  const { stage, clock } = page
  const lane = find('wall-table')
  const wall = new ThinView(stage, lane)
  const slider = new Slider('wall-slider', (value) => `${value} m/s`)
  const [count, result] = [find('wall-count'), find('wall-result')]
  const pixels = (): number => lane.clientHeight / HEIGHT
  let width = 0
  let rounds = 0
  /** The visitor has chosen the speed. */
  let isChosen = false

  const shoot = (isShown: boolean): void => {
    const flight = wall.shoot(slider.value, isShown)
    result.textContent = isChosen ? wordsOf(slider.value, flight, wall.size.wall) : shortWordsOf(slider.value, flight)
    clock.wake()
  }
  const act = (): void => {
    isChosen = true
    // The slider says its own value, so a reader for the screen says the words only here.
    result.ariaLive = 'polite'
    shoot(true)
  }
  const resize = (): void => {
    const now = lane.clientWidth / pixels()
    if (now === width) return
    width = now
    wall.resize(thinSize(width, HEIGHT))
    lane.querySelector('svg')!.setAttribute('viewBox', `0 ${-HEIGHT} ${width} ${HEIGHT}`)
    // The lines that were made with the site are for another width. Now they are drawn here.
    lane.querySelector('.print')!.innerHTML = `<path class="wall" d="M${wall.size.wall},-14V${14 - HEIGHT}" />`
    find('wall-slower').textContent = String(wall.slower)
    if (!isChosen) slider.set(firstSpeed(width))
    shoot(false)
  }
  resize()
  slider.on(
    () => {
      isChosen = true
      result.ariaLive = 'off'
      shoot(false)
    },
    (_, isDragged) => {
      if (isDragged && !page.isStill) shoot(true)
    },
  )
  tapOn([find('wall-go'), lane], act)

  /* First, the engine plays all of them as fast as it can, without a picture. Then one sees them. */
  let game: ManyShots | undefined
  find('wall-many').addEventListener('click', () => {
    const own = (game = new ManyShots(wall.size.wall - START))
    const shots: OneShot[] = []
    let spent = 0
    clock.work((isLate) => {
      // Somebody has pressed it once more.
      if (own !== game) return true
      const start = performance.now()
      do shots.push(own.shoot())
      while (shots.length < MANY && !isLate())
      spent += performance.now() - start
      if (shots.length < MANY) return false
      wall.drawMany(shots, !page.isStill, (seen) => {
        const isDone = seen.length === MANY
        count.setAttribute('aria-busy', String(!isDone))
        count.textContent = manyWords(seen, isDone ? spent / 1000 : undefined)
      })
      clock.wake()
      return true
    })
  })
  return {
    part: wall,
    corner: (box) => ({ x: box.left, y: box.bottom, pixels: pixels() }),
    next: () => {
      // Nobody has touched it yet: a speed at which a look only at the end of each step would miss the wall, and the highest one.
      if (!isChosen && !isHeld('wall')) slider.set(rounds++ % 2 ? SPEEDS.most : firstSpeed(width))
      shoot(true)
    },
    resize,
  }
}
