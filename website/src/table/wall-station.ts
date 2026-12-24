// "A wall of 0.1 mm stops a ball at 300 m/s": one slow flight, and a thousand fast ones.
import { find, inWords, isCalm, Slider, type Page, type Station } from './page.ts'
import { firstSpeed, ManyShots, SPEEDS, wordsOf } from './thin.ts'
import { thinSize, ThinView } from './thin-view.ts'

/** The height of the lane in mm. Its width goes with the window. */
const HEIGHT = 130

export function wallStation({ stage, clock }: Page): Station {
  const lane = find('wall-table')
  const wall = new ThinView(stage, lane)
  const slider = new Slider('wall-slider', (value) => `${value} m/s`)
  const [many, count, result] = [find('wall-many'), find('wall-count'), find('wall-result')]
  const pixels = (): number => lane.clientHeight / HEIGHT
  let width = 0
  /** The visitor has chosen the speed. */
  let isChosen = false

  const shoot = (isShown: boolean): void => {
    const flight = wall.shoot(slider.value, isShown)
    result.textContent = wordsOf(slider.value, flight, wall.size.wall)
    find('wall-slower').textContent = inWords(Math.round(wall.slower))
    clock.wake()
  }
  const resize = (): void => {
    const now = lane.clientWidth / pixels()
    if (now === width) return
    width = now
    wall.resize(thinSize(width, HEIGHT))
    lane.querySelector('svg')!.setAttribute('viewBox', `0 ${-HEIGHT} ${width} ${HEIGHT}`)
    // The lines that were made with the site are for another width. Now they are drawn here.
    lane.querySelector('.print')!.innerHTML = `<path class="wall" d="M${wall.size.wall},-14V${14 - HEIGHT}" />`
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
    () => shoot(!isCalm.matches),
  )
  find('wall-go').addEventListener('click', () => {
    // The slider says its own value, so a reader for the screen says the words only here.
    result.ariaLive = 'polite'
    shoot(true)
  })

  const shots = new ManyShots()
  let isBusy = false
  many.addEventListener('click', () => {
    if (isBusy) return
    const goal = shots.shots + 1000
    const set = (busy: boolean): void => {
      isBusy = busy
      many.setAttribute('aria-disabled', String(busy))
      count.setAttribute('aria-busy', String(busy))
    }
    set(true)
    clock.work((isLate) => {
      do shots.shoot()
      while (shots.shots < goal && !isLate())
      count.innerHTML = `<strong>${inWords(shots.shots)}</strong> balls, ${SPEEDS.least} to ${SPEEDS.most} m/s, at many angles: <strong>${inWords(shots.hits)}</strong> hits, and <strong>${inWords(shots.through)}</strong> balls through.`
      if (shots.shots < goal) return false
      set(false)
      return true
    })
  })
  return {
    part: wall,
    corner: (box) => ({ x: box.left, y: box.bottom, pixels: pixels() }),
    show: () => shoot(true),
    resize,
  }
}
