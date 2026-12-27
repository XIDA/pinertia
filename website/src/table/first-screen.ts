// The first screen: its size, the lights that count the letters, and every press on it.
import { Group } from 'three'
import { drawn } from './lines.ts'
import { extraOf, freeAt, GOAL, heroLayout, outsideAt, pixelsOf, type HeroLayout, type HeroScreen, type Side } from './hero.ts'
import { HeroView } from './hero-view.ts'
import { Holds } from './holds.ts'
import { LETTERS, LOGO } from './logo.ts'
import { forget } from './mesh.ts'
import { find, onSides, type Page, type Station } from './page.ts'
import { words } from './words.ts'

/** The space bar has a line of its own in the list of the keys. It holds both flippers under this name. */
const SPACE = 'Space'
/** Beside the flippers, a card has so much room below the rail, in mm. */
const CARD = 104

export function firstScreen(page: Page): Station {
  const { stage, clock } = page
  const [hero, cards, goal, menu] = ['hero', 'cards', 'goal', 'bar'].map((id) => find(id)) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement]
  /** The line under the logo, and the slogan. */
  const texts = ['line', 'slogan'].map((name) => hero.querySelector<HTMLElement>(`.${name}`)!)
  const lights = document.querySelector<SVGSVGElement>('#lights')!
  const keys = hero.querySelector<HTMLElement>('.keys')!
  const command = hero.querySelector<HTMLElement>('.command')!
  const [left, right, both] = ['left', 'right', 'both'].map((side) => hero.querySelector<HTMLElement>(`[data-side='${side}']`)!) as [HTMLElement, HTMLElement, HTMLElement]
  const narrow = matchMedia('(max-aspect-ratio: 115/100)')
  let view: HeroView
  let layout: HeroLayout
  let known = ''
  /** What the goal says now, and if everything stood still when it was written. */
  let said = ''
  let wasStill = false
  /** Half as wide as the first words of the goal, in mm. The ones after eight letters are shorter. */
  let half = 0

  const sayLetters = (): void => {
    const { down, wins, isPlayed } = view.hero
    wasStill = page.isStill
    const isWon = down.size === LETTERS.length
    // One sees the lights, and a reader for the screen says the number, but only to somebody who plays: what the ball hits alone does not count.
    const text = !isPlayed && !wasStill ? words.t('table.demo') : wins > 1 ? words.t('table.wonAgain', { times: wins }) : words.t(wins > 0 ? 'table.won' : 'table.goal')
    const now = isPlayed && down.size > 0 && !isWon ? `${text}<span class="sr-only"> ${words.t('table.hit', { hit: down.size })}</span>` : text
    // Only something new, because the reader says whatever is written here.
    if (now !== said) goal.innerHTML = said = now
    goal.ariaLive = isPlayed ? 'polite' : 'off'
    // The letters on the keys do nothing while everything stands, so a reader for the screen leaves them out.
    for (const letter of keys.querySelectorAll<HTMLElement>('.letter')) letter.ariaHidden = `${wasStill}`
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

  const boxOf = (one: Node): DOMRect => {
    const range = document.createRange()
    range.selectNodeContents(one)
    return range.getBoundingClientRect()
  }
  /** A text that is longer than its place between the rails gets smaller. The rest of its size stands in the style. */
  const fitText = (one: HTMLElement): void => {
    one.style.fontSize = ''
    const { width, bottom } = boxOf(one)
    const low = layout.height - (bottom - hero.getBoundingClientRect().top) / layout.pixels
    const room = 2 * freeAt(layout, low) * layout.pixels
    if (width > room) one.style.fontSize = `${(parseFloat(getComputedStyle(one).fontSize) * room) / width}px`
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
    // First, everything goes back to its place. Else it is measured as the last window has left it.
    for (const name of ['text', 'command']) delete hero.dataset[name]
    goal.classList.remove('beside', 'below')
    hero.querySelector('.field')!.before(goal)
    const old = view as HeroView | undefined
    // How wide the words of the goal are depends on the language. They stand in front of what only a reader for the screen says. While the table plays itself, other words stand there, and no reader says those.
    if (!old?.hero.isPlayed) goal.innerHTML = said = words.t('table.goal')
    if (!old?.hero.isPlayed || !old.hero.wins) half = (boxOf(goal.firstChild!).width / 2 / parseFloat(getComputedStyle(goal).fontSize)) * GOAL.size
    const layoutOf = (text: number): HeroLayout => heroLayout({ ...screen, text, goal: half } satisfies HeroScreen)
    // On a phone, there may be no room for the goal between the flippers. The words below the table take some of it. Then the goal stands with the other words.
    const isElsewhere = layoutOf(screen.isWide ? 0 : cards.offsetHeight).goal === undefined
    if (isElsewhere && screen.isWide) keys.prepend(goal)
    goal.classList.toggle('beside', isElsewhere && screen.isWide)
    goal.classList.toggle('below', isElsewhere && !screen.isWide)
    // Beside the flippers, there may be room only for less text, or for one line that says how to play. Then the rest comes below the table.
    const room = CARD * pixelsOf(screen)
    for (const text of ['short', 'shorter', 'shortest', 'line', 'below'])
      if (screen.isWide && (hero.dataset['text'] === 'line' ? keys.offsetHeight > room * 0.75 : cards.offsetHeight > room)) hero.dataset['text'] = text
    layout = isElsewhere ? { ...layoutOf(cards.offsetHeight + (screen.isWide ? 0 : goal.offsetHeight)), goal: undefined } : layoutOf(cards.offsetHeight)
    const { pixels, logo, height } = layout
    hero.style.setProperty('--logo', `${LOGO.width * logo.scale * pixels}px`)
    texts.forEach(fitText)
    // On a phone on its side, the command stays on the table, too, if it does not reach the walls.
    if (hero.dataset['text'] === 'line') {
      hero.dataset['command'] = 'beside'
      const [box, whole] = [command.getBoundingClientRect(), hero.getBoundingClientRect()]
      const high = height - (box.top - whole.top) / pixels
      if (whole.width / 2 - (box.right - whole.left) < outsideAt(layout, high) * pixels) delete hero.dataset['command']
    }
    goal.style.top = `${(height - (layout.goal ?? 0)) * pixels}px`
    lights.style.top = `${height * pixels}px`
    for (const name of ['width', 'height']) lights.setAttribute(name, `${pixels}`)
    drawLights(layout)
    view = new HeroView(stage, layout, sayLetters, old)
    if (old) forget(old.group)
    // While everything stands, no new ball comes. So one lies there from the start. But with "reduce motion", somebody may play on a table that does not start by itself.
    if (page.isStill && !view.hero.isAsleep && !(old && clock.runs(part))) view.hero.rest()
    sayLetters()
    group.add(view.group)
  }
  const group = new Group()
  resize()

  const part = {
    element: hero,
    group,
    go: (seconds: number) => view.go(seconds),
    show: (seconds: number) => {
      view.show(seconds)
      if (page.isStill !== wasStill) sayLetters()
      // The names of the keys show which one is down, also while the table plays itself. So one sees how to play.
      for (const [side, row] of [['left', left], ['right', right]] as const) row.classList.toggle('down', view.hero.isUp(side) && !holds.has(side, SPACE, true))
      both.classList.toggle('down', holds.has('left', SPACE))
    },
    get isAwake() {
      return view.isMoving
    },
  }
  const holds = new Holds()
  const press = (side: Side, on: boolean, event: Event, who: unknown = 'key'): void => {
    view.hero.isOneByOne = page.isStill
    if (holds.set(side, on, who)) view.hero.press(side, on, view.play.after(clock.since(event)))
    // A finger that goes down may still want to scroll. It plays only when it goes up on its own.
    if (on ? event.type !== 'pointerdown' || (event as PointerEvent).pointerType === 'mouse' : event.type === 'pointerup') view.hero.begin()
    clock.wake()
  }
  // A finger that only wants to scroll must not start the game. So a table that rests waits until it is a real tap.
  onSides(hero, press, () => !view.hero.isAsleep && clock.runs(part))

  return {
    part,
    game: () => ({ from: view.play, group: view.group }),
    corner: (box) => ({ x: box.left + box.width / 2, y: box.top + layout.height * layout.pixels, pixels: layout.pixels }),
    resize,
    press,
    // Somebody is there, so another three balls come.
    next: () => {
      view.hero.isOneByOne = false
      view.hero.unplayed = 0
      clock.wake()
    },
  }
}
