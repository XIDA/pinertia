// The first screen is a pinball table of the size of the window: the letters of the logo are its targets, and the text lies beside the flippers,
// like the cards on a real table. Only the table and its rules. The picture is made elsewhere, so a test can play this in Node.
import { createWorld, slope, STEPS_PER_SECOND, type Solid, type World, type XY } from 'pinertia'
import { Bot, type Seen } from './bot.ts'
import { DISTANCE, LEAN } from './lens.ts'
import { HOME, LAST_DOT, LETTERS, letterShapes, LOGO, onTable, type Letter, type LogoPlace } from './logo.ts'

export type Side = 'left' | 'right'

/** All in mm. x = 0 is the middle of the window, and y = 0 its lower edge. */
export interface HeroLayout {
  /** How many pixels a mm has. */
  readonly pixels: number
  readonly width: number
  readonly height: number
  readonly isWide: boolean
  /** The middle of the upper wall. Above it is the menu. */
  readonly ceiling: number
  /** The middle of each side wall. */
  readonly side: number
  readonly logo: LogoPlace
  readonly radius: number
  readonly pivot: XY
  readonly flipperLength: number
  /** How long a new ball rolls along the swoosh, in seconds. It makes the way as high as the swoosh of the logo, at any size. */
  readonly roll: number
  /** The lower border, one ball below the tips of the flippers. A plate begins here, as on a real table, and a lost ball rolls under it. */
  readonly edge: number
  /** Half of the width of this border. */
  readonly end: number
  /** Radius of the upper corners. */
  readonly corner: number
  /** Where each side wall ends and the guide to the flipper starts. */
  readonly guide: number
  /** Middle of the text under the logo, and of the slogan below it. */
  readonly line: number
  readonly slogan: number
  /** The lights above the flippers, one for each letter, and half of their size. None if there is no room. */
  readonly lights: readonly XY[]
  readonly light: number
  /** Middle of the words below the lights. None if there is no room. */
  readonly goal: number | undefined
}

/** The first screen of the page, in pixels. */
export interface HeroScreen {
  readonly width: number
  /** The height of the window, but at least what the page needs. With large letters, the bar is higher, and that comes on top. */
  readonly height: number
  readonly isWide: boolean
  /** The height of the menu. */
  readonly menu: number
  /** The height of the text. In a wide window it lies beside the flippers, and in a narrow one below the table. */
  readonly text: number
  /** Half of the width of the words below the lights, in mm, when their letters have the size of `GOAL`. Without it, or if it is less, they are as wide as in English. */
  readonly goal?: number
}

/** The table leans by 6.5 degrees, as a real one. */
const GRAVITY = slope(6.5)
/** Angle of a flipper at rest and pressed, in degrees. */
export const STOPS = [-28, 26] as const
const REST = (STOPS[0] * Math.PI) / 180
/** The thickness of a flipper at its pivot and at its tip, in mm. */
const [THICK, TIP] = [20, 13] as const
/** The height of a narrow table without its text, in mm. */
const NARROW = 442
/** In a wider window, the side walls stand inside of it, in mm. So a ball is soon back at the flippers. Chosen. */
const WIDEST = 1800
/** Half of the size of the English words below the lights when their letters are `size` high, all in mm. Measured. The paper above them, in mm, and the least size of the letters that one can read, in pixels. Both chosen, and the style has both sizes, too. */
export const GOAL = { half: 43, high: 7, size: 9.5, free: 9, least: 11 } as const
/** The share of the slope that a rolling ball feels. The rest turns it. */
const ROLLING = 5 / 7

/** The rails: how thick and how high they are, and how much paper one sees between them and the edge of the window, all in mm. Chosen. */
export const RAIL = { thick: 6, high: 15, free: 4 } as const
/** The top of the upper wall is drawn at most so much higher in the window than its foot, in mm. */
const LEANS = (RAIL.high * (0.5 + LEAN)) / DISTANCE

/** How many pixels a mm of the first table has. */
export const pixelsOf = ({ width, height, isWide }: Pick<HeroScreen, 'width' | 'height' | 'isWide'>): number => (isWide ? height / 520 : Math.min(width / 400, height / 620))

/** The height of a menu with one line, in pixels. */
const MENU = 56
/** What a bar with large letters needs more. The whole table moves down by so much. */
export const extraOf = (menu: number): number => Math.max(0, menu - MENU)

/** The table for a first screen of this size. */
export function heroLayout(screen: HeroScreen): HeroLayout {
  const { isWide } = screen
  const pixels = pixelsOf(screen)
  const width = Math.min(screen.width / pixels, WIDEST)
  // A narrow table shrinks with the window, but its text does not. If there is not enough room, the page gets longer.
  const low = isWide ? 6 : Math.max(178, screen.text / pixels)
  const height = Math.max(screen.height / pixels, isWide ? 0 : NARROW + low) + extraOf(screen.menu) / pixels
  // One sees all of the wall, also its top, which leans out of the table. The style has the same number: 15 mm.
  const ceiling = height - screen.menu / pixels - RAIL.free - LEANS - RAIL.thick / 2
  const side = (width / 2 - RAIL.free) * (1 - (RAIL.high * pixels) / (DISTANCE * screen.height)) - RAIL.thick / 2
  const scale = Math.min(1.5, (width - (isWide ? 130 : 64)) / LOGO.width)
  const radius = HOME.r * scale
  const logo = { scale, left: (-LOGO.width / 2) * scale, top: ceiling - 8 - 14 * scale }
  // Between the flippers, a ball has half of its size as room.
  const flipperLength = isWide ? 72 : Math.min(72, width * 0.155)
  const pivotX = flipperLength * Math.cos(REST) + 6.5 + radius * 1.45
  const pivot: XY = [-pivotX, low + 96]
  const end = pivotX + 11
  const corner = isWide ? 90 : 60
  const line = logo.top - 96 * scale - (isWide ? 26 : 34)
  const slogan = line - (isWide ? 21 : 32)
  const light = isWide ? 11 : 8
  const lights = lightsOf(slogan - (isWide ? 12 : 11), pivot[1] + (isWide ? 40 : 34), light)
  // The words lie below every light that is above them, with some paper between them, and over the flippers.
  const larger = Math.max(1, GOAL.least / (GOAL.size * pixels))
  // Longer words come nearer to the lights beside them, so they need paper there, too.
  const half = (screen.goal !== undefined && screen.goal > GOAL.half ? screen.goal + GOAL.free : GOAL.half) * larger
  const goal = Math.min(...lights.filter(([x]) => Math.abs(x) < half + light).map(([, y]) => y)) - light - GOAL.free - GOAL.high * larger
  return {
    pixels,
    width,
    height,
    isWide,
    ceiling,
    side,
    logo,
    radius,
    pivot,
    flipperLength,
    roll: 0.83 * Math.sqrt(scale / 1.5),
    edge: pivot[1] + flipperLength * Math.sin(REST) - TIP / 2 - 2 * radius,
    end,
    corner,
    // In a very wide window, the guides are flatter, so that they end below the round corners.
    guide: Math.min(pivot[1] + 12 + (width / 2 - end) * 0.45, ceiling - corner - 25),
    line,
    slogan,
    light,
    lights,
    goal: lights.length > 0 && goal - GOAL.high * larger > pivot[1] + 34 ? goal : undefined,
  }
}

/** Paper between a text and the rails beside it, in mm. Chosen. */
const MARGIN = 6
/** So far to each side of the middle, a text has free floor: between the side walls, or lower down between the guides to the flippers. `low` is the lower edge of the text. */
export function freeAt({ side, guide, end, pivot }: HeroLayout, low: number): number {
  const steep = (guide - pivot[1] - 12) / (side - end)
  const away = RAIL.thick / 2 + MARGIN
  return Math.min(side - away, end + (low - pivot[1] - 12) / steep - away * Math.sqrt(1 + 1 / steep ** 2))
}

/** So far from the middle, the paper outside of the table begins: beside the plate, or higher up beside the guides to the flippers. `high` is the upper edge of what stands there. */
export function outsideAt({ side, guide, end, pivot }: HeroLayout, high: number): number {
  const steep = (guide - pivot[1] - 12) / (side - end)
  const away = RAIL.thick / 2 + MARGIN
  return Math.max(end + away, end + (high - pivot[1] - 12) / steep + away * Math.sqrt(1 + 1 / steep ** 2))
}

/** The lights in a bow between these two heights, or in a flatter one if there is little room. */
function lightsOf(high: number, low: number, size: number): XY[] {
  const room = high - low - 2 * size
  if (room < 0) return []
  const length = (LETTERS.length - 1) * 2.4 * size
  const rise = Math.min(room, length * 0.2)
  // A bow that is so long and rises so much, as a part of a circle.
  const half = Math.max(0.01, (4 * rise) / length)
  const radius = length / 2 / half
  const top = high - size - (room - rise) / 2
  return LETTERS.map((_, i): XY => {
    const angle = half * ((2 * i) / (LETTERS.length - 1) - 1)
    return [radius * Math.sin(angle), top - radius * (1 - Math.cos(angle))]
  })
}

/** The height of the letters above the page. */
export const LETTER_HEIGHT = 26

export function heroSolids(layout: HeroLayout): Solid[] {
  const { width, ceiling, side, corner, logo, radius, pivot, flipperLength, edge, end, guide, isWide, slogan } = layout
  /** Under the plate, out of sight. */
  const under = edge - 3 * radius
  /** Between the floor and the plate, a ball has a little more than its own size. */
  const gap = 2 * radius + 2
  const wall = (path: XY[], thick: number = RAIL.thick, top: number = RAIL.high, bottom = 0) => ({ is: 'wall', path, thick, top, bottom }) as const
  const both = (make: (x: 1 | -1) => ReturnType<typeof wall>) => [make(-1), make(1)]
  // On the page: from here
  const flipper = (id: Side, x: 1 | -1): Solid => ({
    id,
    shapes: [{
      is: 'wall',
      path: [[x * pivot[0], pivot[1]], [x * (pivot[0] + flipperLength), pivot[1]]],
      thick: THICK, thickEnd: TIP,
      bottom: 2, top: 28,
    }],
    motion: {
      is: 'hinge',
      at: [x * pivot[0], pivot[1], 0],
      stops: [x * STOPS[0], x * STOPS[1]],
      tipSpeed: { up: 8.5 },
    },
    bounce: { slow: 0.6, fast: 0.4 },
    grip: 0.4,
  })
  // On the page: to here
  // A bumper stands on each side, but only where a ball has room all around it. In a gap of its own size, it would lie for ever.
  const size = isWide ? 24 : 20
  const room = 2.8 * radius
  const logoEnd = (LOGO.width / 2) * logo.scale
  const across = isWide ? (width / 2 + logoEnd) / 2 : width * 0.23
  const steep = (guide - pivot[1] - 12) / (width / 2 - end)
  const railAt = pivot[1] + 12 + (across - end) * steep
  const lowest = railAt + 4 + (size + room) * Math.sqrt(1 + steep * steep)
  const highest = (isWide ? ceiling - 3 : slogan - 11) - size - room
  const isFree = highest > lowest && (!isWide || side - 3 - across > size + room)
  const up = Math.min(highest, Math.max(lowest, isWide ? logo.top - 62 * logo.scale : (slogan + guide) / 2 - 12))
  const bumpers: XY[] = isFree ? [[-across, up], [across, up]] : []
  return [
    {
      id: 'floor',
      shapes: [{ is: 'floor', outline: [[-width, under], [width, under], [width, ceiling + 50], [-width, ceiling + 50]], z: 0 }],
      bounce: 0.3,
      grip: 0.25,
    },
    {
      id: 'rails',
      shapes: [
        ...both((x) => wall([[x * side, ceiling - corner], [x * side, guide], [x * end, pivot[1] + 12]])),
        // The front of the plate, and the walls beside it. They are as high as it is, or their corners would not meet in the picture.
        ...both((x) => wall([[x * end, pivot[1] + 12], [x * end, edge]], RAIL.thick, gap + 4)),
        wall([[-end, edge], [end, edge]], RAIL.thick, gap + 4, gap),
        wall([[-side + corner, ceiling], [side - corner, ceiling]]),
        { is: 'arc', at: [side - corner, ceiling - corner], radius: corner, start: 0, sweep: 90, thick: 6, top: 15 },
        { is: 'arc', at: [corner - side, ceiling - corner], radius: corner, start: 90, sweep: 90, thick: 6, top: 15 },
      ],
      bounce: 0.45,
      grip: 0.2,
    },
    // Not drawn. Higher than the rails: no ball hops out of the table, or onto the plate. And below the plate, the way of a lost ball.
    {
      id: 'fence',
      shapes: [
        ...both((x) => wall([[x * side, ceiling + 1], [x * side, guide], [x * end, pivot[1] + 12]], 5.8, 200)),
        wall([[-side, ceiling + 1], [side, ceiling + 1]], 6, 200),
        wall([[-end, edge], [end, edge]], 5.8, 200, gap),
        ...both((x) => wall([[x * end, edge], [x * end, under]])),
      ],
      bounce: 0.45,
      grip: 0.2,
    },
    // On the page: from here
    ...LETTERS.map(
      (letter): Solid => ({
        id: letter,
        tag: 'letter',
        shapes: letterShapes(letter, logo, LETTER_HEIGHT),
        bounce: 0.5,
        grip: 0.2,
        decide: ({ speed }) => (speed > 0.15 ? Math.max(0.7, Math.min(speed * 0.6, 2)) : 'bounce'),
      }),
    ),
    ...bumpers.map(
      (at, i): Solid => ({
        id: `bumper ${i + 1}`,
        shapes: [wall([at], 2 * size, 30)],
        bounce: 0.5,
        grip: 0.2,
        kick: { speed: 1.6, above: 0.15 },
      }),
    ),
    // On the page: to here
    flipper('left', 1),
    flipper('right', -1),
  ]
}

/** So long, in seconds, all letters stay down before they come up again. */
const PAUSE = 1.2
/** The ball leaves the P with a jump of this speed, in m/s. So it comes about 50 mm high, and one sees it leave through the open foot of the P. Chosen: with 1.3, it seemed to jump over the P on a phone. */
const HOP = 1

/** What the picture and the text want to know about a step. */
export interface HeroEvents {
  /** A letter went down, or all of them came up again. */
  onLetters?: () => void
  /** Somebody plays now, or the table plays itself again. */
  onTurn?: () => void
  /** A ball has hit a letter with this speed in m/s. */
  onHit?: (letter: Letter, speed: number) => void
  /** Something gave a ball a kick. */
  onKick?: (id: string) => void
}

/** `rolling`: a new ball comes along the swoosh. `home`: it lies in the P. `play`: it is free. `gone`: it rolled under the plate. */
export type Phase = 'rolling' | 'home' | 'play' | 'gone'

export class Hero {
  readonly layout: HeroLayout
  readonly world: World = createWorld()
  /** The letters that were hit, and that count. */
  readonly down = new Set<Letter>()
  /** They still lie flat, but do not count any more. Each comes up as soon as no ball is on it. */
  private readonly rising = new Set<Letter>()
  /** What was down before the hand of a visitor came. */
  private old: readonly Letter[] | undefined
  /** The buttons that somebody holds, and those that the table holds itself while nobody plays. */
  private readonly held = new Set<Side>()
  private readonly own = new Set<Side>()
  private readonly bot: Bot
  phase: Phase = 'gone'
  /** The P lies flat, because a new ball rolls into it. That is no hit. */
  isOpen = false
  /** Seconds in this phase. */
  since = 0
  /** Somebody plays. Before that, and when they have gone, the table plays itself. */
  isPlayed = false
  /** Each ball waits for a press of its own. */
  isOneByOne = false
  /** How often somebody hit all letters. */
  wins = 0
  /** Balls in a row that nobody played. */
  unplayed = 0
  private ball: number | undefined
  private readonly events: HeroEvents
  private readonly chance: () => number
  private still = 0
  /** The last bumper, and how often a ball hit it one time after the other. */
  private bumped = { id: '', times: 0 }
  /** So many seconds, all letters are down. */
  private waited = 0

  /** `chance` gives numbers from 0 to 1, as Math.random does. A test gives its own, so that it can play the same game again. */
  constructor(layout: HeroLayout, events: HeroEvents = {}, chance: () => number = Math.random) {
    this.layout = layout
    this.events = events
    this.chance = chance
    this.bot = new Bot(chance)
    this.world.gravity = GRAVITY
    for (const solid of heroSolids(layout)) this.world.put(solid)
    this.since = 1
  }

  /** Goes on with the game of a table that had another size: its letters, and the buttons that somebody holds. Only the ball starts again. */
  follow(old: Hero): void {
    for (const letter of old.down) {
      this.world.switch(letter, false)
      this.down.add(letter)
    }
    this.waited = old.waited
    this.isPlayed = old.isPlayed
    this.isOneByOne = old.isOneByOne
    this.wins = old.wins
    for (const side of old.held) this.press(side, true)
    this.old = old.old
    if (old.isAsleep) this.rest()
    // The new ball takes the place of the one that was in play. So it is for the press that shot that one.
    this.unplayed = old.isOneByOne && old.phase === 'play' ? 0 : old.unplayed
  }

  /** The button of a flipper goes down or up, `after` this many seconds. */
  press(side: Side, on: boolean, after = 0): void {
    if (on && this.held.size === 0 && !this.isPlayed) this.old = [...this.down]
    this.move(this.held, side, on, after)
    // The table keeps its hands off for as long as a visitor holds a button. A flipper that both hold stays up.
    if (on) this.letGo()
    // Between two balls, a press is for the next one. A ball is unplayed only from the last release on.
    if (on) this.unplayed = this.isOneByOne && this.phase === 'play' ? 1 : 0
    else if (!this.isOneByOne) this.unplayed = 0
  }

  /** The table takes its own hands off the flippers. */
  private letGo(): void {
    this.bot.rest()
    for (const side of [...this.own]) this.move(this.own, side, false)
  }

  /** A flipper stays up as long as anybody holds it: the visitor or the table itself. */
  private move(by: Set<Side>, side: Side, on: boolean, after = 0): void {
    const wasUp = this.isUp(side)
    if (on) by.add(side)
    else by.delete(side)
    if (this.isUp(side) !== wasUp) this.world.power(side, on, after)
  }

  /** The ball in play, as this flipper sees it. */
  private seen(side: Side): Seen | undefined {
    const [ball] = this.world.balls
    if (!ball || this.phase !== 'play') return undefined
    const { pivot, flipperLength, radius } = this.layout
    const x = side === 'left' ? 1 : -1
    const [dx, dy] = [ball.x * x - pivot[0], ball.y - pivot[1]]
    const [cos, sin] = [Math.cos(REST), Math.sin(REST)]
    const along = (dx * cos + dy * sin) / flipperLength
    return { along, gap: dy * cos - dx * sin - radius - (THICK + (TIP - THICK) * Math.min(1, along)) / 2, falls: ball.vx * x * sin - ball.vy * cos }
  }

  /** Somebody or the table itself holds this button. */
  isUp(side: Side): boolean {
    return this.held.has(side) || this.own.has(side)
  }

  /** Somebody plays, and has not only touched the table to scroll. The ball goes on. Nobody wins with a letter that the table has hit, but a letter that fell while the finger was down stays with the visitor. */
  begin(): void {
    if (this.isPlayed) return
    this.isPlayed = true
    this.letGo()
    this.raise(this.old ?? [...this.down])
    this.old = undefined
    this.events.onTurn?.()
  }

  /** These letters do not count any more. */
  private raise(letters: readonly Letter[]): void {
    for (const letter of letters) if (this.down.delete(letter)) this.rising.add(letter)
    this.waited = 0
    this.events.onLetters?.()
  }

  /** The letter lies flat in the page. */
  isFlat(letter: Letter): boolean {
    return this.down.has(letter) || this.rising.has(letter) || (letter === 'P' && this.isOpen)
  }

  /** Nothing moves, and nothing will until somebody plays. */
  get isAsleep(): boolean {
    return this.phase === 'home' && this.unplayed >= (this.isOneByOne ? 1 : 3) && this.since > 0.6
  }

  /** The ball lies in the P from the start, and nothing moves until somebody plays. */
  rest(): void {
    this.ball = this.world.add({ at: this.placeOf(HOME.at, this.layout.radius), radius: this.layout.radius })
    this.world.hold(this.ball, true)
    this.unplayed = 3
    this.enter('home')
    this.since = 1
  }

  /** This place of the logo, for a ball of this size that lies there. */
  private placeOf([x, y]: readonly [number, number], radius: number): [number, number, number] {
    const [a, b] = onTable(this.layout.logo, [x, y])
    return [a, b, radius]
  }

  step(advance: () => unknown = () => this.world.step()): void {
    const { world, layout } = this
    this.since += 1 / STEPS_PER_SECOND
    if (this.phase === 'gone' && this.since > 0.45) this.start()
    if (this.phase === 'home' && this.since > 0.6 && !this.isAsleep) this.drop()
    if (this.phase === 'rolling') this.grow()
    if (this.phase === 'rolling' && !this.isOpen && this.since > layout.roll / 2) this.open()
    if (!this.isPlayed && !this.isOneByOne && this.held.size === 0) for (const side of ['left', 'right'] as const) this.move(this.own, side, this.bot.holdsNow(side, this.seen(side), this.since))
    advance()
    this.hear()
    this.rise()
    const ball = world.balls[0]
    if (!ball) return
    if (this.phase === 'rolling' && this.since >= layout.roll) this.land()
    else if (this.phase === 'play') {
      // Now, nobody sees it any more.
      if (ball.y < layout.edge - 1.6 * layout.radius || !Number.isFinite(ball.y)) return this.lose()
      this.still = Math.abs(ball.vx) + Math.abs(ball.vy) < 0.02 ? this.still + 1 : 0
      // A ball that lies on a raised flipper may lie there. Everything else gets a small push, as a player pushes a table.
      if (this.still > 1.5 * STEPS_PER_SECOND && this.held.size === 0) {
        this.still = 0
        world.push(ball.id, [this.chance() - 0.5, 0.4, 0])
      }
      if (ball.y > layout.height + 100) this.lose()
    }
  }

  private enter(phase: Phase): void {
    this.phase = phase
    this.since = 0
  }

  /** A new ball comes out of the dot of the last i, already rolling, on the way that ends in the P. */
  private start(): void {
    const { logo: { scale }, roll } = this.layout
    const radius = LAST_DOT.r * scale
    const from = this.placeOf(LAST_DOT.at, radius)
    const to = this.placeOf(HOME.at, radius)
    const velocity = [
      (to[0] - from[0]) / roll / 1000,
      (to[1] - from[1]) / roll / 1000 - (GRAVITY[1] * ROLLING * roll) / 2,
      0,
    ] as const
    const turning = 180_000 / Math.PI / radius
    this.ball = this.world.add({ at: from, radius, velocity, spin: [-velocity[1] * turning, velocity[0] * turning, 0] })
    this.enter('rolling')
  }

  /** It grows on its way as the swoosh does. */
  private grow(): void {
    const { scale } = this.layout.logo
    const share = Math.min(1, this.since / this.layout.roll)
    this.world.change(this.ball!, { radius: (LAST_DOT.r + (HOME.r - LAST_DOT.r) * share) * scale })
  }

  /** The P opens for the ball as a gate does. */
  private open(): void {
    this.isOpen = true
    this.world.switch('P', false)
  }

  /** The ball is in the P, and the P closes around it, but not if it was hit. */
  private land(): void {
    const { radius } = this.layout
    this.world.change(this.ball!, { radius })
    this.world.hold(this.ball!, true)
    this.world.place(this.ball!, { at: this.placeOf(HOME.at, radius) })
    this.isOpen = false
    if (!this.isFlat('P')) this.world.switch('P', true)
    this.enter('home')
  }

  private drop(): void {
    this.world.place(this.ball!, { at: this.placeOf(HOME.at, this.layout.radius), velocity: [0, -0.3 * this.chance(), HOP] })
    if (!this.world.hold(this.ball!, false)) return
    // During the whole last ball, nobody has held a button.
    this.unplayed = this.held.size > 0 && !this.isOneByOne ? 0 : this.unplayed + 1
    if (this.unplayed > 1 && this.isPlayed) {
      this.isPlayed = false
      this.events.onTurn?.()
    }
    this.enter('play')
  }

  private lose(): void {
    this.world.remove(this.ball!)
    this.still = 0
    this.enter('gone')
  }

  /** A letter that was hit goes down, and lies flat in the page. */
  private hear(): void {
    for (const { solid, speed } of this.world.hits) {
      const letter = LETTERS.find((one) => one === solid)
      if (solid.startsWith('bumper')) {
        this.events.onKick?.(solid)
        this.bumped = { id: solid, times: this.bumped.id === solid ? this.bumped.times + 1 : 1 }
        // Between a bumper and the wall above it, a ball could go up and down for ever, and a round corner sends it back each time.
        // So every fourth hit in a row pushes it to the middle of the table, by 0.25 m/s more than the one before. Chosen.
        if (this.bumped.times % 4 === 0 && this.phase === 'play') this.world.push(this.ball!, [(-Math.sign(this.world.balls[0]!.x) * this.bumped.times) / 16, 0, 0])
      }
      if (solid === 'left' || solid === 'right' || letter) this.bumped.times = 0
      if (!letter || this.isFlat(letter)) continue
      this.events.onHit?.(letter, speed)
      this.world.switch(letter, false)
      this.down.add(letter)
      if (this.down.size === LETTERS.length && this.isPlayed) this.wins++
      this.events.onLetters?.()
    }
  }

  /** When all letters are down, they come up again after a moment. While a finger may still turn out to be a swipe, nobody knows whose letters they are. */
  private rise(): void {
    if (this.down.size === LETTERS.length && (this.isPlayed || this.held.size === 0) && (this.waited += 1 / STEPS_PER_SECOND) >= PAUSE) this.raise([...this.down])
    for (const letter of this.rising) if (!(letter === 'P' && this.isOpen) && this.world.switch(letter, true)) this.rising.delete(letter)
  }
}
