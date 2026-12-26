// The picture of the tape: the table, the whole known game as a line, and the way of the ball in the last second.
import { STEPS_PER_SECOND } from 'pinertia'
import { Play } from 'pinertia/play'
import { Group, Quaternion } from 'three'
import type { Part } from './clock.ts'
import { drawn, pathOf } from './lines.ts'
import { ballMesh, meshOf } from './mesh.ts'
import type { Game } from './page.ts'
import type { Stage } from './stage.ts'
import { LENGTH, type Tape } from './tape.ts'

/** The way back is so many times faster than the game. */
const BACK = 5

export class TapeView implements Part {
  readonly element: HTMLElement
  readonly group = new Group()
  readonly tape: Tape
  isPlaying = false
  /** A finger holds the slider, so the time stands. */
  isHeld = false
  /** It runs backwards, down to this step. */
  back: number | undefined
  onStep: (() => void) | undefined
  private readonly ball: Group
  private readonly lines: SVGGElement
  private readonly parts = new Map<string, Group>()
  play: Play
  /** How the ball was turned at the moment of the last `seek`. From there on, `play` turns it. */
  private readonly turned = new Quaternion()
  /** The place of the ball up to which its way is drawn. */
  private drawnTo = ''

  constructor(stage: Stage, element: HTMLElement, tape: Tape) {
    this.tape = tape
    this.element = element
    this.lines = element.querySelector<SVGGElement>('[data-lines]')!
    this.tape.seek(0)
    this.play = new Play(this.tape.world)
    const { paints } = stage
    for (const solid of this.tape.world.solids) {
      if (solid.id === 'floor' || solid.id === 'fence') continue
      const isKick = solid.tag === 'bumper' || solid.motion
      const mesh = meshOf(solid, isKick ? paints.coral : paints.rail)
      this.parts.set(solid.id, mesh)
      this.group.add(mesh)
    }
    this.ball = ballMesh(stage.ball, stage.stripe)
    this.ball.scale.setScalar(13.5)
    this.group.add(this.ball)
    this.drawWays()
  }

  get game(): Game {
    return { from: this.play, group: this.group }
  }

  get isAwake(): boolean {
    return this.isPlaying && !this.isHeld
  }

  go(seconds: number): void {
    const { tape } = this
    if (this.back !== undefined) {
      const { back } = this
      this.seek(Math.max(back, tape.now - Math.ceil(seconds * STEPS_PER_SECOND * BACK)))
      if (tape.now > back) this.back = back
      return this.onStep?.()
    }
    this.play.go(seconds, (step) => {
      // The game may be over before the time of this frame is.
      if (tape.now >= LENGTH) return step()
      tape.step(step)
      this.onStep?.()
    })
    if (tape.now < LENGTH) return
    this.isPlaying = false
    this.seek(LENGTH)
    this.onStep?.()
  }

  /** Goes to another step, and starts to draw from there: a save does not know how the ball is turned, and the tape does. */
  seek(step: number): void {
    this.back = undefined
    this.tape.seek(step)
    this.turned.set(...this.tape.turned)
    this.play = new Play(this.tape.world)
  }

  show(): void {
    const { now, world } = this.tape
    const { at, turned } = this.play.ball(world.balls[0]!.id)!
    this.ball.position.set(...at)
    this.ball.quaternion.set(...turned).multiply(this.turned)
    // Between two steps, the line ends at the ball, and not where the ball will be.
    if (`${now} ${at}` !== this.drawnTo) drawn(this.lines, 'path', 'last', { d: pathOf(this.tape.way(now - STEPS_PER_SECOND, now - 1, [at[0], at[1]])), class: 'last' })
    this.drawnTo = `${now} ${at}`
    for (const side of ['left', 'right']) this.parts.get(side)!.rotation.z = (this.play.moved(side) * Math.PI) / 180
  }

  /** The whole game as a line in the page. `old` is what it was before another press. */
  drawWays(old?: string): void {
    if (old !== undefined) drawn(this.lines, 'path', 'old', { d: old, class: 'old' })
    drawn(this.lines, 'path', 'way', { d: pathOf(this.tape.way(0, LENGTH)), class: 'way' })
  }

  /** The way from now on, as it is known. After a few seconds, two games have nothing in common any more. */
  get rest(): string {
    return pathOf(this.tape.way(this.tape.now, this.tape.now + 2.5 * STEPS_PER_SECOND))
  }
}
