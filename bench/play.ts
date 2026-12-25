// Plays a scene and checks what comes out. Works in Node and in a page.
import type { World } from '../src/index.ts'
import type { Create, Scene } from './scenes.ts'

export const timeOf = (work: () => void): number => {
  const start = performance.now()
  work()
  return performance.now() - start
}

/** Plays the first steps, or all of them. `took` hears the time of each step, or of the calls before it if the scene is about them, and `look` sees the world after it. */
export function play(
  scene: Scene,
  create: Create,
  took: (step: number, time: number) => void,
  look?: (world: World) => void,
  steps = scene.steps,
): World {
  const world = scene.build(create)
  for (let step = 0; step < steps; step++) {
    const calls = timeOf(() => scene.play(world, step))
    const time = timeOf(() => world.step())
    took(step, scene.timesCalls ? calls : time)
    look?.(world)
  }
  return world
}

/** A number that changes when one bit of a game changes. */
export class Bits {
  value = 0x811c9dc5
  private readonly number = new Float64Array(1)
  private readonly bytes = new Uint8Array(this.number.buffer)

  readonly look = (world: World): void => {
    for (const { id, x, y, z, vx, vy, vz, sx, sy, sz } of world.balls) this.add(id, x, y, z, vx, vy, vz, sx, sy, sz)
    for (const { ball, speed, after: at, place, away } of [...world.hits, ...world.crossings])
      this.add(ball, speed, at, ...place, ...away)
    for (const { ball, other, speed, after: at, place } of world.ballHits) this.add(ball, other, speed, at, ...place)
    for (const { speed, after: at, place, away } of world.pushedHits) this.add(speed, at, ...place, ...away)
    if (world.strained) this.add(...world.strained.at)
  }

  private add(...numbers: readonly number[]): void {
    for (const one of numbers) {
      this.number[0] = one
      for (const byte of this.bytes) this.value = Math.imul(this.value ^ byte, 0x01000193) >>> 0
    }
  }
}

export const at = (list: readonly number[], share: number): number =>
  list.toSorted((a, b) => a - b)[Math.floor(share * (list.length - 1))]!
export const sumOf = (list: readonly number[]): number => list.reduce((sum, one) => sum + one, 0)

/** A game draws 60 frames in a second. */
export const STEPS_OF_A_FRAME = 4
export const pictures = (times: readonly number[]): number[] =>
  times.flatMap((_, i) => (i % STEPS_OF_A_FRAME === 0 ? [sumOf(times.slice(i, i + STEPS_OF_A_FRAME))] : []))

/** The browser has not warmed up yet: the first shot of a game. */
export const COLD_STEPS = 200
