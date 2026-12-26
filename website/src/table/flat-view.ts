// The picture of the table that is 3D or 2D. Its balls are where the shown world has them. In 2D, everything lies flat on the page.
import { Color, Group } from 'three'
import type { Part } from './clock.ts'
import { FLAT_TABLE, FlatTable, RADIUS, solidSolids } from './flat.ts'
import { ballMesh, meshOf } from './mesh.ts'
import type { Game } from './page.ts'
import type { Stage } from './stage.ts'

/** The table sinks into the page, or stands up again, in so many seconds. Chosen. */
const SINKS = 0.9
/** Not 0, or the light could not find the front of a surface. */
const LEAST = 0.002
/** A ball grows to its size on so many mm of its way into the picture, and shrinks again on its way out. Chosen. */
const EDGE = 40

const BLACK = new Color(0)

export class FlatView implements Part {
  readonly element: HTMLElement
  readonly group = new Group()
  readonly table = new FlatTable()
  /** One sees the 2D world. */
  is2D = false
  /** Hears of each frame after the game has gone on, with the seconds that have passed. */
  onFrame: ((seconds: number) => void) | undefined
  /** More balls are on their way, so the game goes on without any. */
  isWaiting = false
  /** How high everything stands: 1 in 3D, and 0 in 2D. */
  private high = 1
  private readonly solids = new Group()
  /** Each ball stands in a group that is as flat as the table. */
  private readonly balls = new Map<number, Group>()
  private readonly stage: Stage
  private readonly paints: readonly [ball: Stage['ball'], stripe: Stage['ball']]
  /** All balls share its shapes. */
  private readonly model: Group

  constructor(stage: Stage, element: HTMLElement) {
    this.stage = stage
    this.element = element
    const { ball, stripe, paints: { coral, rail } } = stage
    this.paints = [ball.clone(), stripe.clone()]
    this.model = ballMesh(...this.paints, true)
    for (const solid of solidSolids()) this.solids.add(meshOf(solid, solid.kick ? coral : rail))
    this.group.add(this.solids)
  }

  /** Shows the other world. One sees how the table sinks or stands up, or it `isDone` at once. */
  turn(is2D: boolean, isDone: boolean): void {
    this.is2D = is2D
    if (isDone) this.high = is2D ? 0 : 1
  }

  /** The share of its height that everything has in the picture. It starts and ends softly. */
  private get up(): number {
    return Math.max(LEAST, this.high ** 2 * (3 - 2 * this.high))
  }

  /** Until the table lies flat, one sees the 3D world, lower and lower. */
  get game(): Game {
    const { table, group } = this
    return this.high === 0 ? { from: table.flatPlay, is2D: true, group } : { from: table.solidPlay, high: this.up, group }
  }

  get isAwake(): boolean {
    return this.isWaiting || this.high !== (this.is2D ? 0 : 1) || this.table.flat.balls.length > 0
  }

  go(seconds: number): void {
    const by = seconds / SINKS
    this.high = this.is2D ? Math.max(0, this.high - by) : Math.min(1, this.high + by)
    this.table.go(seconds)
    this.onFrame?.(seconds)
  }

  show(): void {
    const { solid, flat, solidPlay, flatPlay } = this.table
    const { up } = this
    this.solids.scale.z = up
    // In 2D, a ball is a flat disc in its own color, without light.
    for (const [i, { color, specular }] of [this.stage.ball, this.stage.stripe].entries()) {
      const own = this.paints[i]!
      own.color.lerpColors(BLACK, color, up)
      own.emissive.lerpColors(color, BLACK, up)
      own.specular.lerpColors(BLACK, specular, up)
    }
    const seen = new Set<number>()
    for (const { id } of (this.is2D ? flat : solid).balls) {
      seen.add(id)
      const ball = this.balls.get(id) ?? this.newBall(id)
      const [turning] = ball.children as [Group]
      const place = this.is2D ? flatPlay.ball(id)! : solidPlay.ball(id)!
      const [x, y] = place.at
      if (typeof place.turned === 'number') turning.rotation.set(0, 0, place.turned)
      else turning.quaternion.set(...place.turned)
      const size = RADIUS * Math.max(0.001, Math.min(1, (FLAT_TABLE.high + RADIUS - y) / EDGE, (y - FLAT_TABLE.low + RADIUS) / EDGE))
      ball.position.set(x, y, RADIUS * up)
      ball.scale.set(size, size, size * up)
    }
    for (const [id, ball] of this.balls)
      if (!seen.has(id)) {
        ball.removeFromParent()
        this.balls.delete(id)
      }
    // What lies flat on the page has no shadow.
    const isFlat = this.high === 0
    for (const part of [this.solids, ...this.balls.values()]) part.traverse((one) => (one.castShadow = !isFlat))
  }

  private newBall(id: number): Group {
    const ball = new Group()
    ball.add(this.model.clone())
    this.balls.set(id, ball)
    this.group.add(ball)
    return ball
  }
}
