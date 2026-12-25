// The picture of the thin wall: one flight, shown slowly, with the outlines of the ball at the end of each step. Or the ways of many shots.
import { Group } from 'three'
import type { Part } from './clock.ts'
import { drawn } from './lines.ts'
import { ballMesh, forget, meshOf } from './mesh.ts'
import type { Stage } from './stage.ts'
import { circlesOf, fly, NARROW, RADIUS, slowerIn, START, THICK, THICKER, wallAt, type Flight, type OneShot } from './thin.ts'

/** The width and the height of the picture in mm, and where the wall and the start are. It is wider in a wide window. */
export interface ThinSize {
  readonly width: number
  readonly height: number
  readonly wall: number
  readonly start: number
}
export const thinSize = (width: number, height: number): ThinSize => ({ width, height, wall: wallAt(width), start: START })

/** The ball leaves a trail: where it was in the last so many seconds of the show. So one also sees a ball that crosses the lane between two pictures. Chosen. */
const TRAIL = 0.35
/** Many shots are drawn in so many seconds, and in so many pieces, and stay so long after that. Chosen. */
const [DRAWN, PIECES, STAY] = [2.5, 50, 4]

export class ThinView implements Part {
  readonly element: HTMLElement
  readonly group = new Group()
  size: ThinSize = thinSize(0, 0)
  private flight: Flight | undefined
  private readonly ball: Group
  private readonly lines: SVGGElement
  private wall: Group | undefined
  private readonly stage: Stage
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
    const y = -height / 2
    for (const [name, places] of Object.entries(circlesOf(flight, wall)))
      places.filter((x) => x <= width - RADIUS).forEach((x, i) => drawn(this.piece(name), 'circle', `${i}`, { cx: x.toFixed(2), cy: y, r: RADIUS }))
    // A very fast ball would be far outside of the picture, so an arrow shows the way.
    const far = flight.blind.at(-1)!
    if (far > width - RADIUS) {
      const end = width - 10
      drawn(this.piece('far'), 'path', 'arrow', { class: 'far', d: `M${wall + 10},${y}H${end}m-9,-7l9,7l-9,7` })
      drawn(this.piece('far'), 'text', 'how far', { class: 'far', x: (wall + end) / 2, y: y - 10 }).textContent = `${Math.round(far - wall).toLocaleString('en-US')} mm${width < NARROW ? '' : ' behind the wall'}`
    }
    this.show()
    return flight
  }

  /** Draws the way of each shot up to its hit, a few at a time or all at once. `onDrawn` hears which ones one sees, and in any case of all of them. */
  drawMany(shots: readonly OneShot[], isShown: boolean, onDrawn: (seen: readonly OneShot[]) => void): void {
    this.clear()
    this.shown = null
    this.many = { shots, onDrawn, time: isShown ? 0 : DRAWN, pieces: 0 }
    this.show()
  }

  /** Nothing of the last show stays. */
  private clear(): void {
    const { many } = this
    this.many = undefined
    if (many && many.pieces < PIECES) many.onDrawn(many.shots)
    for (const name of ['ends', 'hit', 'blind', 'far', 'many']) this.piece(name).replaceChildren()
  }

  /** A part of the lines, made when it is needed. */
  private piece(name: string): SVGGElement {
    return drawn(this.lines, 'g', name, { class: name }) as SVGGElement
  }

  get isAwake(): boolean {
    return this.shown !== null || (this.many !== undefined && this.many.time < DRAWN + STAY)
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
    const { wall, height } = this.size
    const now = this.shown ?? Infinity
    const x = this.placeAt(now)
    // Nothing grips it, so it does not roll.
    this.ball.position.set(x, height / 2, RADIUS)
    const from = this.placeAt(now - TRAIL)
    const hit = this.flight.hit.time * this.slower
    const far = now >= hit && now - TRAIL <= hit ? wall - RADIUS : Math.max(x, from)
    drawn(this.lines, 'path', 'trail', { class: 'trail', d: this.shown === null ? '' : `M${Math.min(x, from).toFixed(2)},${-height / 2}H${far.toFixed(2)}` })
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
