// The picture of the loop, from the side: the page is the wall behind it. The way of the ball is drawn in space, where the ball goes.
import { Play } from 'pinertia/play'
import { Group, Mesh, MeshBasicMaterial } from 'three'
import { STEPS_PER_SECOND, type XYZ } from 'pinertia'
import type { Part } from './clock.ts'
import { HEIGHTS, RADIUS, ROAD, type LoopTable, type Try } from './loop.ts'
import { ballMesh, bandOf, forget, meshOf } from './mesh.ts'
import type { Game } from './page.ts'
import { ABOVE, LINES, type Stage } from './stage.ts'

/** Of the lines, in mm. */
const [WIDE, RING] = [2.6, 1.8]

export class LoopView implements Part {
  readonly element: HTMLElement
  readonly group = new Group()
  /** The ball rolls. */
  isAwake = false
  /** Seconds until the ball has gone the way that is drawn. After that, it only rolls to and fro. */
  private left = 0
  private readonly table: LoopTable
  private readonly side = new Group()
  private readonly ball: Group
  private readonly stage: Stage
  private play: Play
  private lines = new Group()
  /** The colors of the path and of the ring once more, for the debug drawing. */
  private readonly over: readonly MeshBasicMaterial[]
  private height = HEIGHTS.least as number
  private seconds = 0

  constructor(stage: Stage, element: HTMLElement, table: LoopTable) {
    this.stage = stage
    this.table = table
    this.element = element
    // The height of the world goes up on the page, and its y goes into the page.
    this.side.rotation.x = -Math.PI / 2
    this.group.add(this.side)
    const { coral, ink, rail: [line, , glass] } = stage.paints
    this.over = [coral, ink].map(([{ color }]) => {
      const paint = new MeshBasicMaterial({ transparent: true, depthWrite: false })
      // The same one, so it changes with the page.
      paint.color = color
      return paint
    })
    this.side.add(meshOf({ shapes: [ROAD] }, [line, glass, glass]))
    this.ball = ballMesh(stage.ball, stage.stripe)
    this.ball.scale.setScalar(RADIUS)
    this.side.add(this.ball, this.lines)
    this.play = new Play(this.table.world)
  }

  /** The ball waits at this height, and the page shows how it will go. */
  put(height: number): Try {
    this.height = height
    const one = this.table.try(height)
    this.seconds = one.way.length / STEPS_PER_SECOND
    this.wait()
    forget(this.lines)
    this.lines = new Group()
    const { coral, ink } = this.stage.paints
    const lines = [bandOf(one.way, WIDE, coral[0]), ...(one.leaves ? [ringAt(one.leaves, ink[0])] : [])]
    this.lines.add(...lines)
    // They are a result, so the debug drawing does not hide them: there, they come once more above its lines.
    lines.forEach(({ geometry }, i) => {
      const line = new Mesh(geometry, this.over[i])
      line.layers.set(LINES)
      line.renderOrder = ABOVE
      this.lines.add(line)
    })
    this.side.add(this.lines)
    return one
  }

  /** Lets the ball go. In a show, the next round comes before the ball lies still. */
  run(isShow: boolean): void {
    this.wait()
    this.isAwake = true
    this.left = isShow ? this.seconds : Infinity
  }

  get game(): Game {
    return { from: this.play, group: this.side }
  }

  get isOver(): boolean {
    return this.left <= 0
  }

  private wait(): void {
    this.table.put(this.height)
    this.play = new Play(this.table.world)
    this.isAwake = false
  }

  go(seconds: number): void {
    this.play.go(seconds, (step) => this.table.step(step))
    this.left -= seconds
    if (this.table.isStill) this.isAwake = false
  }

  show(): void {
    const { at, turned } = this.play.ball(this.table.ball)!
    this.ball.position.set(...at)
    this.ball.quaternion.set(...turned)
  }
}

/** As large as the ball, around this place. */
function ringAt([x, y, z]: XYZ, paint: Parameters<typeof bandOf>[2]): Mesh {
  const circle = Array.from({ length: 49 }, (_, i): XYZ => {
    const angle = (i * Math.PI) / 24
    // A little in front of the line.
    return [x + RADIUS * Math.cos(angle), y - 0.5, z + RADIUS * Math.sin(angle)]
  })
  return bandOf(circle, RING, paint)
}
