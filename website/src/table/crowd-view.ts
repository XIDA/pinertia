// The picture of the table that fills with balls, and the measurement of its steps. All balls together are drawn in three pieces.
import { STEPS_PER_SECOND, type XY } from 'pinertia'
import { Play } from 'pinertia/play'
import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three'
import type { Part } from './clock.ts'
import { Cost, Crowd, CROWD_TABLE, FRAME } from './crowd.ts'
import { meshOf } from './mesh.ts'
import type { Game } from './page.ts'
import type { Stage } from './stage.ts'

/** After a frame that came late, at most so many steps are made up for, as many as a screen with 20 frames in a second needs. Else each late frame would make the next one later. Then the game is slower than real. */
const MADE_UP = 12
const STEP = 1 / STEPS_PER_SECOND
/** If the frames come only after so many seconds, for so many of them, the picture is too slow. Chosen: 20 frames in a second. */
const [SLOW, SLOW_FRAMES] = [0.05, 20]
/** The steps may take so much of the time between two frames. No step starts that would most likely end later, so the others are left out. A screen with fewer frames needs more steps for each of them, and has more time for them. Chosen. */
const LONGEST = 0.72

export class CrowdView implements Part {
  readonly element: HTMLElement
  readonly group = new Group()
  /** Many balls can slow the page down. That says nothing about the other tables, so they keep their picture. */
  readonly isHeavy = true
  crowd = new Crowd()
  cost = new Cost()
  /** So many seconds it still moves. */
  left = 0
  /** Hears of each frame, with the seconds that have passed. */
  onFrame: ((seconds: number) => void) | undefined
  private play = new Play(this.crowd.world)
  /** The lower wall twice: in the color of what kicks, and in that of what stands still. */
  private readonly kicker = new Group()
  private readonly pieces = new Group()
  private balls: InstancedMesh[] = []
  private readonly stage: Stage
  private slow = 0
  /** The browser is slow with code that it does not know yet. So the first second of all says nothing. */
  private cold = STEPS_PER_SECOND
  /** So many balls were there in the last frame. */
  private known = 0

  constructor(stage: Stage, element: HTMLElement) {
    this.stage = stage
    this.element = element
    const { coral, rail } = stage.paints
    for (const solid of this.crowd.world.solids) {
      if (solid.id === 'floor' || solid.id === 'fence' || solid.id === 'kicker') continue
      this.group.add(meshOf(solid, solid.id === 'rails' ? rail : coral))
    }
    const wall = this.crowd.world.solids.find(({ id }) => id === 'kicker')!
    this.kicker.add(meshOf(wall, coral), meshOf(wall, rail))
    this.group.add(this.kicker, this.pieces)
    this.room(64)
  }

  /** Room for so many balls in the picture. */
  private room(count: number): void {
    for (const one of this.balls) one.dispose()
    this.pieces.clear()
    const { ball, stripe } = this.stage
    const [half, turn] = [0.2, Math.PI * 2]
    this.balls = ([
      [0, Math.PI / 2 - half, 5, ball],
      [Math.PI / 2 - half, 2 * half, 2, stripe],
      [Math.PI / 2 + half, Math.PI / 2 - half, 5, ball],
    ] as const).map(([from, size, rows, material]) => {
      const geometry = new SphereGeometry(1, 16, rows, 0, turn, from, size)
      // So one sees the stripe from above.
      geometry.rotateX(0.9)
      const mesh = new InstancedMesh(geometry, material, count)
      mesh.castShadow = true
      mesh.frustumCulled = false
      return mesh
    })
    // All three stand at the same places.
    const [first] = this.balls as [InstancedMesh]
    first.instanceMatrix.setUsage(DynamicDrawUsage)
    for (const one of this.balls) one.instanceMatrix = first.instanceMatrix
    this.pieces.add(...this.balls)
  }

  /** A new try with ten balls. */
  reset(): void {
    const { isKicking } = this.crowd
    this.crowd = new Crowd()
    this.crowd.isKicking = isKicking
    this.play = new Play(this.crowd.world)
    this.cost = new Cost()
    this.slow = 0
  }

  add(at?: XY): void {
    this.crowd.add(at)
  }

  /** The newest balls go again, until only so many are `wanted`. */
  back(wanted: number): void {
    this.crowd.back(wanted)
    this.known = this.crowd.balls
    this.cost.change()
  }

  /** The lower wall kicks the balls up, or lets them pile up. Both cost different times, so the measurement begins again. */
  kick(on: boolean): void {
    this.crowd.isKicking = on
    this.cost = new Cost()
    this.slow = 0
  }

  get game(): Game {
    return { from: this.play, group: this.group, balls: this.crowd.balls }
  }

  get isAwake(): boolean {
    return this.left > 0
  }

  /** The frames come too late, whatever the steps cost. */
  get isSlow(): boolean {
    return this.slow >= SLOW_FRAMES
  }

  go(seconds: number): void {
    this.left -= seconds
    this.slow = seconds > SLOW ? this.slow + 1 : 0
    const { crowd, cost } = this
    crowd.feed()
    if (crowd.balls !== this.known) cost.change()
    this.known = crowd.balls
    const start = performance.now()
    let [before, longest] = [start, 0]
    const each = (step: () => void): void => {
      step()
      const now = performance.now()
      if (this.cold > 0) this.cold--
      else cost.add(now - before)
      longest = Math.max(longest, now - before)
      before = now
    }
    const most = LONGEST * Math.max(FRAME, Math.min(seconds, SLOW) * 1000)
    // Step by step, so that one can stop in between.
    for (let due = Math.min(seconds, MADE_UP * STEP); due > 0 && before - start + longest < most; due -= STEP) this.play.go(Math.min(due, STEP), each)
    this.onFrame?.(seconds)
  }

  show(): void {
    const { balls } = this.crowd.world
    const [first] = this.balls as [InstancedMesh]
    if (balls.length > first.instanceMatrix.count) {
      this.room(2 * balls.length)
      return this.show()
    }
    const [place, turned, size, matrix] = [new Vector3(), new Quaternion(), new Vector3(), new Matrix4()]
    balls.forEach(({ id, radius }, i) => {
      const now = this.play.ball(id)!
      matrix.compose(place.set(...now.at), turned.set(...now.turned), size.setScalar(radius))
      first.setMatrixAt(i, matrix)
    })
    for (const one of this.balls) one.count = balls.length
    first.instanceMatrix.needsUpdate = true
    const [on, off] = this.kicker.children as [Group, Group]
    on.visible = this.crowd.isKicking
    off.visible = !on.visible
  }

  /** The place on the table under this point of the window. */
  placeOf({ clientX, clientY }: { readonly clientX: number; readonly clientY: number }): XY {
    const box = this.element.getBoundingClientRect()
    const { left, right, low, high } = CROWD_TABLE
    return [left + ((clientX - box.left) / box.width) * (right - left), high - ((clientY - box.top) / box.height) * (high - low)]
  }
}
