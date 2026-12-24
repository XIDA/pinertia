// The picture of the thin wall: one flight, shown slowly, and the outlines of the ball at the end of each step.
import { Group } from 'three'
import type { Part } from './clock.ts'
import { drawn } from './lines.ts'
import { ballMesh, forget, meshOf } from './mesh.ts'
import type { Stage } from './stage.ts'
import { circlesOf, fly, NARROW, RADIUS, START, THICK, THICKER, wallAt, type Flight } from './thin.ts'

/** The width and the height of the picture in mm, and where the wall and the start are. It is wider in a wide window. */
export interface ThinSize {
  readonly width: number
  readonly height: number
  readonly wall: number
  readonly start: number
}
export const thinSize = (width: number, height: number): ThinSize => ({ width, height, wall: wallAt(width), start: START })

/** A flight is shown for so many seconds, however fast it is. */
const SHOWN = 2.6

export class ThinView implements Part {
  readonly element: HTMLElement
  readonly group = new Group()
  flight: Flight | undefined
  /** How many times slower than real it is shown. */
  slower = 1
  private readonly ball: Group
  private readonly lines: SVGGElement
  private wall: Group | undefined
  private readonly stage: Stage
  size: ThinSize = thinSize(0, 0)
  /** Seconds of the show, or null when it is over. */
  private shown: number | null = null

  constructor(stage: Stage, element: HTMLElement) {
    this.stage = stage
    this.element = element
    this.lines = element.querySelector<SVGGElement>('[data-lines]')!
    this.ball = ballMesh(stage.ball, stage.stripe)
    this.ball.scale.setScalar(RADIUS)
    this.group.add(this.ball)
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
    this.flight = flight
    this.shown = isShown ? 0 : null
    const last = flight.way.at(-1)!.time
    this.slower = SHOWN / last
    const y = -height / 2
    const circles = (name: string, places: readonly number[], className: string): void => {
      const group = drawn(this.lines, 'g', name, { class: className })
      group.replaceChildren()
      places.filter((x) => x <= width - RADIUS).forEach((x, i) => drawn(group, 'circle', `${i}`, { cx: x.toFixed(2), cy: y, r: RADIUS }))
    }
    for (const [name, places] of Object.entries(circlesOf(flight, wall))) circles(name, places, name)
    // A very fast ball would be far outside of the picture, so an arrow shows the way.
    const isFar = flight.blind.at(-1)! > width - RADIUS
    const end = width - 10
    drawn(this.lines, 'path', 'far', { class: 'far', d: isFar ? `M${wall + 10},${y}H${end}m-9,-7l9,7l-9,7` : '' })
    drawn(this.lines, 'text', 'how far', { class: 'far', x: (wall + end) / 2, y: y - 10 }).textContent = isFar ? `${Math.round(flight.blind.at(-1)! - wall).toLocaleString('en-US')} mm${width < NARROW ? '' : ' behind the wall'}` : ''
    this.show()
    return flight
  }

  get isAwake(): boolean {
    return this.shown !== null
  }

  go(seconds: number): void {
    this.shown! += seconds
    if (this.shown! >= SHOWN) this.shown = null
  }

  show(): void {
    if (!this.flight) return
    const { way } = this.flight
    const last = way.at(-1)!.time
    const time = this.shown === null ? last : (this.shown / SHOWN) * last
    const next = Math.max(1, way.findIndex((one) => one.time >= time))
    const [a, b] = [way[next - 1]!, way[next]!]
    const share = b.time > a.time ? (time - a.time) / (b.time - a.time) : 1
    // Nothing grips it, so it does not roll.
    this.ball.position.set(a.x + (b.x - a.x) * share, this.size.height / 2, RADIUS)
  }
}
