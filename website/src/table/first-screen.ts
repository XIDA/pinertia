// The first screen: its size, the lights that count the letters, and every press on it.
import { Group } from 'three'
import { drawn } from './lines.ts'
import { extraOf, heroLayout, pixelsOf, type HeroLayout, type HeroScreen, type Side } from './hero.ts'
import { HeroView } from './hero-view.ts'
import { Holds } from './holds.ts'
import { LETTERS } from './logo.ts'
import { forget } from './mesh.ts'
import { find, tap, type Page, type Station } from './page.ts'

/** Beside the flippers, a card has so much room below the rail, in mm. */
const CARD = 104

export function firstScreen(page: Page): Station {
  const { stage, clock } = page
  const [hero, cards, goal, menu] = ['hero', 'cards', 'goal', 'bar'].map((id) => find(id)) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement]
  const lights = document.querySelector<SVGSVGElement>('#lights')!
  const keys = hero.querySelector<HTMLElement>('.keys')!
  const narrow = matchMedia('(max-aspect-ratio: 115/100)')
  let view: HeroView
  let layout: HeroLayout
  let known = ''

  const sayLetters = (): void => {
    const { down, wins, isPlayed } = view.hero
    const isWon = down.size === LETTERS.length
    // One sees the lights, and a reader for the screen says the number, but only to somebody who plays: what the ball hits alone does not count.
    const words = wins > 0 ? `All eight!${wins > 1 ? ` ×${wins}` : ''}` : 'Hit all eight letters.'
    goal.innerHTML = isPlayed && down.size > 0 && !isWon ? `${words}<span class="sr-only"> ${down.size} of 8 hit.</span>` : words
    goal.ariaLive = isPlayed ? 'polite' : 'off'
    lights.classList.toggle('won', isWon)
    LETTERS.forEach((letter, i) => lights.children[i]?.classList.toggle('lit', down.has(letter)))
  }
  const drawLights = ({ lights: places, light }: HeroLayout): void => {
    lights.replaceChildren()
    LETTERS.forEach((letter, i) => {
      const at = places[i]
      if (!at) return
      const one = drawn(lights, 'g', letter, { transform: `translate(${at[0].toFixed(1)} ${(-at[1]).toFixed(1)})` })
      drawn(one, 'circle', 'ring', { r: light })
      drawn(one, 'text', 'letter', { y: light * 0.38, 'font-size': light * 1.15 }).textContent = letter[0]!
    })
  }

  /** Builds the table again, but only if the window has really changed. The bar of a phone that comes and goes changes nothing here. */
  const resize = (): void => {
    // How high the window is, and at least what the table needs, stands in the style.
    hero.style.setProperty('--menu', `${menu.offsetHeight}px`)
    const high = parseFloat(getComputedStyle(hero).minHeight)
    const screen = { width: hero.clientWidth, height: high - extraOf(menu.offsetHeight), menu: menu.offsetHeight, isWide: !narrow.matches }
    const now = `${JSON.stringify(screen)} ${document.fonts.status}`
    if (now === known) return
    known = now
    hero.style.setProperty('--mm', `${pixelsOf(screen)}px`)
    // Beside the flippers, there may be room only for less text, or for one line that says how to play. Then the rest comes below the table.
    delete hero.dataset['text']
    const room = CARD * pixelsOf(screen)
    for (const text of ['short', 'shorter', 'line', 'below'])
      if (screen.isWide && (hero.dataset['text'] === 'line' ? keys.offsetHeight > room * 0.75 : cards.offsetHeight > room)) hero.dataset['text'] = text
    layout = heroLayout({ ...screen, text: cards.offsetHeight } satisfies HeroScreen)
    const { pixels, logo, height } = layout
    hero.style.setProperty('--logo', `${304 * logo.scale * pixels}px`)
    goal.classList.toggle('sr-only', layout.goal === undefined)
    goal.style.top = `${(height - (layout.goal ?? 0)) * pixels}px`
    lights.style.top = `${height * pixels}px`
    for (const name of ['width', 'height']) lights.setAttribute(name, `${pixels}`)
    drawLights(layout)
    const old = view as HeroView | undefined
    view = new HeroView(stage, layout, sayLetters, old)
    if (old) forget(old.group)
    if (!old && page.isStill) view.hero.rest()
    sayLetters()
    group.add(view.group)
  }
  const group = new Group()
  resize()

  const part = {
    element: hero,
    group,
    go: (seconds: number) => view.go(seconds),
    show: (seconds: number) => view.show(seconds),
    get isAwake() {
      return view.isMoving
    },
  }
  const holds = new Holds()
  const press = (side: Side, on: boolean, event: Event, who: unknown = 'key'): void => {
    if (holds.set(side, on, who)) view.hero.press(side, on, view.play.after(clock.since(event)))
    // A finger that goes down may still want to scroll. It plays only when it goes up on its own.
    if (on ? event.type !== 'pointerdown' || (event as PointerEvent).pointerType === 'mouse' : event.type === 'pointerup') view.hero.begin()
    clock.wake()
  }
  const sideOf = ({ clientX }: MouseEvent): Side => (clientX < hero.clientWidth / 2 ? 'left' : 'right')
  const isOther = ({ target }: Event): boolean => (target as Element).closest('a, button') !== null
  const touches = new Map<number, Side>()
  /** A finger is down on a table that rests. */
  let isTap = false
  hero.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || isOther(event)) return
    // A finger that only wants to scroll must not start the game. So a table that rests waits until it is a real tap.
    isTap = event.pointerType !== 'mouse' && (view.hero.isAsleep || !clock.runs(part))
    if (isTap) return
    letGo(event)
    touches.set(event.pointerId, sideOf(event))
    press(sideOf(event), true, event, event.pointerId)
  })
  hero.addEventListener('click', (event) => {
    if (isTap && !isOther(event)) tap(press, sideOf(event), event)
  })
  const letGo = (event: Event, pointer = (event as PointerEvent).pointerId): void => {
    const side = touches.get(pointer)
    if (!side) return
    touches.delete(pointer)
    press(side, false, event, pointer)
  }
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (event) => letGo(event))
  // Another window hears how the button goes up.
  addEventListener('blur', (event) => [...touches.keys()].forEach((pointer) => letGo(event, pointer)))

  return {
    part,
    corner: (box) => ({ x: box.left + box.width / 2, y: box.top + layout.height * layout.pixels, pixels: layout.pixels }),
    resize,
    press,
    // Somebody is there, so another three balls come.
    next: () => {
      view.hero.unplayed = 0
      clock.wake()
    },
  }
}
