// The picture of the thin wall: one flight, shown slowly, with the outlines of the ball at the end of each step. Or the ways of many shots.
import { createWorld, STEPS_PER_SECOND } from 'pinertia'
import { Group } from 'three'
import type { Part } from './clock.ts'
import { drawn } from './lines.ts'
import { ballMesh, forget, meshOf } from './mesh.ts'
import type { Game } from './page.ts'
import type { Stage } from './stage.ts'
import { words } from './words.ts'
import { blindTime, circlesOf, fly, NARROW, RADIUS, slowerIn, START, THICK, THICKER, wallAt, type Flight, type OneShot } from './thin.ts'
import { exact } from '../words.ts'

/** The width and the height of the picture in mm, and where the wall and the start are. It is wider in a wide window. */
export interface ThinSize {
  readonly width: number
  readonly height: number
  readonly wall: number
  readonly start: number
}
export const thinSize = (width: number, height: number): ThinSize => ({ width, height, wall: wallAt(width), start: START })

/** The ball leaves a trail: where it was in the last so many seconds of the show. So one also sees a ball that crosses the lane between two frames. Chosen. */
const TRAIL = 0.35
/** Many shots are drawn in so many seconds, and in so many pieces, and stay for so many ms after that. Chosen. */
const [DRAWN, PIECES, STAY] = [2.5, 50, 6000]

export class ThinView implements Part {
  readonly element: HTMLElement
  readonly group = new Group()
  size: ThinSize = thinSize(0, 0)
  private flight: Flight | undefined
  private readonly ball: Group
  private readonly lines: SVGGElement
  private wall: Group | undefined
  private readonly stage: Stage
  /** What the flight leaves in the picture, and from when on, in seconds after the shot. */
  private marks: { readonly mark: SVGElement; readonly from: number }[] = []
  /** Seconds of the show, or null when it is over. */
  private shown: number | null = null
  /** The shots that are drawn now, and what hears which of them one sees. */
  private many: { readonly shots: readonly OneShot[]; readonly onDrawn: (seen: readonly OneShot[]) => void; time: number; pieces: number } | undefined

  constructor(stage: Stage, element: HTMLElement) {
    this.stage = stage
    this.element = element
    this.lines = element.querySelector<SVGGElement>('[data-lines]')!
    this.ball = ballMesh(stage.ball, stage.stripe)
    this.ball.scale.setScalar(RADIUS)
    this.group.add(this.ball)
  }

  /** The flight that one sees is over in a few steps. So its lines come from a world of their own, with the same wall, and with the ball where it is now. */
  get game(): Game {
    const { group, ball, size, flight } = this
    const from = createWorld()
    from.put({ id: 'wall', shapes: [{ is: 'wall', path: [[size.wall, 14], [size.wall, size.height - 14]], thick: THICK, top: 46 }], bounce: 0.8, grip: 0 })
    if (flight) from.add({ at: [ball.position.x, ball.position.y, ball.position.z] })
    return { from, group, kinds: ['still', 'ball'] }
  }

  /** How many times slower than real it is shown. */
  get slower(): number {
    return slowerIn(this.size.width)
  }

  resize(size: ThinSize): void {
    this.size = size
    if (this.wall) forget(this.wall)
    const solid = { id: 'wall', shapes: [{ is: 'wall', path: [[size.wall, 14], [size.wall, size.height - 14]], thick: THICK, top: 46 }], bounce: 0.8, grip: 0 } as const
    this.wall = meshOf(solid, this.stage.paints.ink, (THICK * THICKER) / 2)
    this.group.add(this.wall)
  }

  shoot(speed: number, isShown: boolean): Flight {
    const { start, wall, height, width } = this.size
    const flight = fly(speed, start, wall)
    this.clear()
    this.flight = flight
    this.shown = isShown ? 0 : null
    this.ball.visible = true
    const y = -height / 2
    const mark = (from: number, mark: SVGElement): SVGElement => (this.marks.push({ mark, from }), mark)
    const { ends, hit, blind } = circlesOf(flight, wall)
    const circle = (name: string, i: number, x: number): SVGElement => drawn(this.piece(name), 'circle', `${i}`, { cx: x.toFixed(2), cy: y, r: RADIUS })
    ends.forEach((x, i) => mark((i + 1) / STEPS_PER_SECOND, circle('ends', i, x)))
    mark(flight.hit.time, circle('hit', 0, hit[0]!))
    // From the hit on, it flies through the wall, up to the end of the step.
    mark(flight.hit.time, circle('blind', 0, blind[0]!))
    // A very fast ball would be far outside of the picture, so an arrow shows the way.
    const far = flight.blind.at(-1)!
    if (far > width - RADIUS) {
      const end = width - 10
      mark(blindTime(flight), drawn(this.piece('far'), 'path', 'arrow', { class: 'far', d: `M${wall + 10},${y}H${end}m-9,-7l9,7l-9,7` }))
      mark(blindTime(flight), drawn(this.piece('far'), 'text', 'how far', { class: 'far', x: (wall + end) / 2, y: y - 10 })).textContent =
        width < NARROW ? words.t('table.mm', { mm: exact(far - wall, 0) }) : words.t('table.wall.far', { far: exact(far - wall, 0) })
    }
    this.show()
    return flight
  }

  /** Draws the way of each shot up to its hit, a few at a time or all at once. `onDrawn` hears which ones one sees, and in any case of all of them. */
  drawMany(shots: readonly OneShot[], isShown: boolean, onDrawn: (seen: readonly OneShot[]) => void): void {
    this.clear()
    this.shown = null
    this.flight = undefined
    this.ball.visible = false
    this.many = { shots, onDrawn, time: isShown ? 0 : DRAWN, pieces: 0 }
    this.show()
  }

  /** Nothing of the last show stays. */
  private clear(): void {
    const { many } = this
    this.many = undefined
    if (many && many.pieces < PIECES) many.onDrawn(many.shots)
    this.marks = []
    for (const name of ['ends', 'hit', 'blind', 'far', 'many', 'trail']) this.piece(name).replaceChildren()
  }

  /** A part of the lines, made when it is needed. */
  private piece(name: string): SVGGElement {
    return drawn(this.lines, 'g', name, { class: name }) as SVGGElement
  }

  get isAwake(): boolean {
    return this.shown !== null || (this.many !== undefined && this.many.time < DRAWN)
  }

  get stays(): number | undefined {
    return this.many && STAY
  }

  go(seconds: number): void {
    if (this.many) this.many.time += seconds
    if (this.shown === null) return
    this.shown += seconds
    // The trail follows the ball to its start, and is gone a little later.
    if (this.shown >= this.flight!.way.at(-1)!.time * this.slower + TRAIL) this.shown = null
  }

  show(): void {
    this.showMany()
    if (!this.flight) return
    const { wall, height, width } = this.size
    const now = this.shown ?? Infinity
    const time = now / this.slower
    for (const { mark, from } of this.marks) mark.style.visibility = time >= from ? '' : 'hidden'
    const { ends, blind } = this.flight
    // Its first step is its speed.
    const ghost = Math.min(blind.at(-1)!, ends[0]! + (blind[1]! - blind[0]!) * STEPS_PER_SECOND * time)
    drawn(this.piece('blind'), 'circle', '0', { cx: Math.min(ghost, width + 2 * RADIUS).toFixed(2) })
    const x = this.placeAt(now)
    // Nothing grips it, so it does not roll.
    this.ball.position.set(x, height / 2, RADIUS)
    const from = this.placeAt(now - TRAIL)
    const hit = this.flight.hit.time * this.slower
    const far = now >= hit && now - TRAIL <= hit ? wall - RADIUS : Math.max(x, from)
    drawn(this.piece('trail'), 'path', '0', { d: this.shown === null ? '' : `M${Math.min(x, from).toFixed(2)},${-height / 2}H${far.toFixed(2)}` })
  }

  /** Where the middle of the ball is so many seconds after the start of the show. */
  private placeAt(shown: number): number {
    const { way } = this.flight!
    const time = Math.min(way.at(-1)!.time, Math.max(0, shown / this.slower))
    const next = Math.max(1, way.findIndex((one) => one.time >= time))
    const [a, b] = [way[next - 1]!, way[next]!]
    return a.x + (b.x - a.x) * (b.time > a.time ? (time - a.time) / (b.time - a.time) : 1)
  }

  private showMany(): void {
    const { many } = this
    if (!many || many.pieces === PIECES) return
    const { shots, onDrawn, time } = many
    const pieces = Math.min(PIECES, Math.floor((time / DRAWN) * PIECES))
    const sizeOf = (count: number): number => Math.round((count * shots.length) / PIECES)
    const place = ([x, y]: readonly [number, number]): string => `${(this.size.wall + x).toFixed(1)},${(-this.size.height / 2 - y).toFixed(1)}`
    for (; many.pieces < pieces; many.pieces++) {
      const own = shots.slice(sizeOf(many.pieces), sizeOf(many.pieces + 1))
      drawn(this.piece('many'), 'path', `${many.pieces}`, { d: own.map(({ from, to }) => (to ? `M${place(from)}L${place(to)}` : '')).join('') })
    }
    onDrawn(shots.slice(0, sizeOf(pieces)))
  }
}
