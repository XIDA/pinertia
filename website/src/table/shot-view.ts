// The picture of the shots: the ball that rolls to the flipper, and the ways of all shots as lines in the page.
import { Play } from 'pinertia/play'
import { Group } from 'three'
import type { Part } from './clock.ts'
import { drawn, pointsOf } from './lines.ts'
import { ballMesh, forget, meshOf } from './mesh.ts'
import type { Game } from './page.ts'
import { BACK, isOnTarget, isOver, RADIUS, SHOT_TABLE, ShotTable, TARGET, type FlipperNumbers, type Shot } from './shot.ts'
import type { Stage } from './stage.ts'
import type { World } from 'pinertia'

/** A replay starts so many seconds before the press. */
const BEFORE = 0.4

export class ShotView implements Part {
  readonly element: HTMLElement
  readonly group = new Group()
  /** For the lines, which need many shots, and never disturb the ball that one sees. */
  table: ShotTable
  /** Seconds since the ball started, or null while it waits. Less than 0 if it starts a little after the last frame. */
  time: number | null = null
  onEnd: (() => void) | undefined
  private seen: ShotTable
  private readonly lines: SVGGElement
  private readonly stage: Stage
  private flipper: Group
  private readonly ball: Group
  private readonly target: Group
  /** The target was just hit: a share from 1 down to 0. */
  private glow = 0
  private play: Play
  private press: number | undefined
  private numbers: FlipperNumbers | undefined
  /** The world that one sees still has other numbers. */
  private isOld = false

  constructor(stage: Stage, element: HTMLElement, hasTarget: boolean) {
    this.stage = stage
    this.element = element
    this.lines = element.querySelector<SVGGElement>('[data-lines]')!
    this.table = new ShotTable()
    this.seen = new ShotTable()
    this.seen.reset()
    this.play = new Play(this.seen.world)
    const { paints } = stage
    const { solids } = this.seen.world
    for (const solid of solids) {
      if (solid.id === 'floor' || solid.id === 'flipper') continue
      this.group.add(meshOf(solid, paints.rail))
    }
    this.flipper = this.flipperOf(this.seen.world)
    // The target is a piece of the back wall in another color.
    const { x, half } = TARGET
    this.target = meshOf({ shapes: [{ is: 'wall', path: [[x - half + 5, BACK], [x + half - 5, BACK]], thick: 10.8, top: 18.5 }] }, paints.coral)
    this.target.visible = hasTarget
    this.ball = ballMesh(stage.ball, stage.stripe)
    this.ball.scale.setScalar(RADIUS)
    this.group.add(this.flipper, this.ball, this.target)
  }

  private flipperOf({ solids }: World): Group {
    return meshOf(solids.find(({ id }) => id === 'flipper')!, this.stage.paints.coral)
  }

  /** Draws the way of the ball that belongs to these numbers: thick up to the back wall, and thin from there on. */
  own(shot: Shot): void {
    this.line('own', shot.way, 'own')
    this.line('later', shot.later, 'later')
  }

  /** Other numbers for the flipper. The ball that one sees waits for the next start. */
  change(numbers: FlipperNumbers): void {
    this.table = new ShotTable(numbers)
    this.numbers = numbers
    this.isOld = true
    this.stop()
    // It may have another length.
    forget(this.flipper)
    this.flipper = this.flipperOf(this.table.world)
    this.group.add(this.flipper)
  }

  /** The world gets the numbers of the flipper that one sees. */
  private renew(): void {
    if (this.isOld) this.seen = new ShotTable(this.numbers)
    this.isOld = false
    this.stop()
  }

  get game(): Game {
    if (this.isOld) this.renew()
    return { from: this.play, group: this.group }
  }

  /** The ball starts, `since` so many seconds after the last frame. */
  start(since = 0): void {
    this.renew()
    this.time = 0
    // The browser may tell of it late. Then the ball rolls already.
    this.go(-since)
  }

  /** The ball is shown from shortly before a press at this moment, and the flipper goes up by itself. */
  replay(press: number, from = Math.max(0, press - BEFORE)): void {
    this.start()
    this.press = press
    this.seen.world.power('flipper', true, press)
    this.go(from)
  }

  /** The visitor presses, `since` so many seconds after the last frame. Returns the exact time between the start of the ball and the press. */
  flip(since: number): number {
    const now = this.time!
    const press = Math.max(0, now + since)
    // The browser may tell of a press only after the steps in which it was. So the ball comes here once more, with the press at its real moment.
    this.replay(press, now)
    return press
  }

  /** The ball lies at its start again. */
  stop(): void {
    this.time = null
    this.press = undefined
    this.seen.reset()
    this.play = new Play(this.seen.world)
  }

  get isAwake(): boolean {
    return this.time !== null || this.glow > 0
  }

  go(seconds: number): void {
    if (this.time === null) return
    const { world } = this.seen
    const before = Math.max(0, this.time)
    this.time += seconds
    this.play.go(Math.max(0, this.time) - before, (step) => {
      step()
      const hit = world.hits.find(({ solid }) => solid === 'back')
      if (hit && isOnTarget({ arrives: hit.place[0] })) this.glow = 1
    })
    if (!isOver(world.balls[0]!.y, this.time, this.press ?? this.time)) return
    this.stop()
    this.onEnd?.()
  }

  show(seconds: number): void {
    this.glow = Math.max(0, this.glow - seconds * 3)
    this.target.scale.z = 1 + this.glow
    const { at, turned } = this.play.ball(this.seen.ball)!
    this.ball.position.set(...at)
    // It shrinks where the picture of the table ends.
    this.ball.scale.setScalar(RADIUS * Math.max(0.001, Math.min(1, (at[1] - SHOT_TABLE.low + 50) / 50)))
    this.ball.quaternion.set(...turned)
    this.flipper.rotation.z = (this.play.moved('flipper') * Math.PI) / 180
  }

  /** Draws a line under a name. */
  line(name: string, way: Shot['way'], className: string): void {
    drawn(this.lines, 'polyline', name, { points: pointsOf(way), class: className })
  }
}
