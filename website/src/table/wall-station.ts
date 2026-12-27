// "A wall of 0.1 mm stops a ball at 300 m/s": one flight, shown slowly, and a thousand of them.
import { find, say, Show, Slider, tapOn, type Page, type Station } from './page.ts'
import { firstSpeed, MANY, ManyShots, manyWords, shortWordsOf, SPEEDS, START, wordsOf, type OneShot } from './thin.ts'
import { thinSize, ThinView } from './thin-view.ts'
import { words } from './words.ts'

/** The height of the lane in mm. Its width goes with the window. */
const HEIGHT = 130

export function wallStation(page: Page): Station {
  const { stage, clock } = page
  const [station, lane, result] = [find('wall'), find('wall-table'), find('wall-result')]
  const wall = new ThinView(stage, lane)
  const slider = new Slider('wall-slider', (speed) => words.t('table.speed', { speed }))
  const show = new Show('wall')
  const pixels = (): number => lane.clientHeight / HEIGHT
  let width = 0
  /** The many shots that the engine plays now. */
  let game: ManyShots | undefined

  const shoot = (isShown: boolean): void => {
    // It takes the place of the many shots, also if they are not ready.
    game = undefined
    const flight = wall.shoot(slider.value, isShown)
    delete station.dataset['many']
    say(result, words.tell((show.isChosen ? wordsOf : shortWordsOf)(slider.value, flight, wall.size.wall)))
    clock.wake()
  }
  const act = (): void => {
    show.isChosen = true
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
    say(find('wall-slower'), words.number(wall.slower))
    if (!show.isChosen) slider.set(firstSpeed(width))
    // The wall has another place now, so the many shots begin again, too.
    if (game || station.dataset['many'] !== undefined) shootMany()
    else shoot(false)
  }
  slider.on(
    () => {
      show.isChosen = true
      result.ariaLive = 'off'
      shoot(false)
    },
    (_, isDragged) => {
      if (isDragged && !page.isStill) shoot(true)
    },
  )
  tapOn([find('wall-go'), lane], act)

  /** First, the engine plays all of them as fast as it can, without a picture. Then one sees them. */
  const shootMany = (): void => {
    const own = (game = new ManyShots(wall.size.wall - START))
    const shots: OneShot[] = []
    let spent = 0
    clock.work((isLate) => {
      // Somebody has done something else.
      if (own !== game) return true
      const start = performance.now()
      do shots.push(own.shoot())
      while (shots.length < MANY && !isLate())
      spent += performance.now() - start
      if (shots.length < MANY) return false
      game = undefined
      station.dataset['many'] = ''
      result.ariaLive = 'polite'
      wall.drawMany(shots, !page.isStill, (seen) => {
        const isDone = seen.length === MANY
        result.setAttribute('aria-busy', String(!isDone))
        say(result, words.tell(manyWords(seen, isDone ? spent / 1000 : undefined)))
      })
      clock.wake()
      return true
    })
  }
  find('wall-many').addEventListener('click', shootMany)
  resize()
  return {
    part: wall,
    main: find('wall-go'),
    game: () => wall.game,
    corner: (box) => ({ x: box.left, y: box.bottom, pixels: pixels() }),
    next: () => {
      // The many shots are not ready yet.
      if (game) return
      // Nobody has touched it yet: a speed at which a look only at the end of each step would miss the wall, the highest one, and the lowest one.
      const speed = show.next([firstSpeed(width), SPEEDS.most, SPEEDS.least])
      if (speed !== undefined) slider.set(speed)
      result.ariaLive = 'off'
      shoot(true)
    },
    resize,
  }
}
