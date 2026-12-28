// Piles for the tests of crowds, each to play with crowds and without, and what a pile must keep to.
import { createWorld, type SavedWorld, type World } from '../src/index.ts'
import { crowds } from '../src/crowds.ts'
import type { Ball, SolverWorld } from '../src/solver/world.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dice, floor, flipper, R, SLOPE, solid, state, wall } from './support.ts'

export const solverOf = (world: World): SolverWorld => (world as RunningWorld)['solver']
export const ballsOf = (world: World): Ball[] => solverOf(world).balls.filter(({ active }) => active)
export const membersOf = (world: World): number => ballsOf(world).filter(({ wasInCrowd }) => wasInCrowd).length

/** An empty world, with crowds or without, also if crowds-on.ts gives them to all others. */
export function make(withCrowds: boolean, maxBalls = 1000): World {
  return createWorld({ maxBalls, crowds: withCrowds ? crowds : undefined })
}

/** The state of a world in one of the other kind, to compare the two ways from the same moment. A game cannot do that: `load` refuses it. */
export function takeOver(to: World, from: SavedWorld, withCrowds: boolean): void {
  const { crowds: _, ...saved } = from
  to.load(withCrowds ? { ...saved, crowds: true } : saved)
}

/** A game that can be played again from its start. `play` is called before each step. */
export interface Scene {
  readonly build: (withCrowds: boolean) => World
  readonly play?: (world: World, step: number) => void
}
export function run({ play }: Scene, world: World, from: number, to: number, look: (step: number) => void = () => {}): void {
  for (let i = from; i < to; i++) {
    play?.(world, i)
    world.step()
    look(i)
  }
}

/** So wide that the pile is about half as high as wide, or higher. */
export const widthFor = (balls: number): number => 34 * Math.ceil(Math.sqrt(balls))
export function cup(withCrowds: boolean, width: number, top = 6000): World {
  const world = make(withCrowds)
  world.gravity = [0, -9.81, 0]
  world.put(solid('cup', wall([[0, top], [0, 0], [width, 0], [width, top]], 5, -40, 40), { bounce: 0.3 })) // prettier-ignore
  return world
}
/** In rows, a little beside their places, so that nothing stands on a point. */
export function fill(
  world: World,
  balls: number,
  width: number,
  seed = 3,
  massOf: (i: number) => number = () => 1,
  from = 25,
): void {
  const d = dice(seed)
  const across = Math.floor((width - 10) / 31)
  for (let i = 0; i < balls; i++) {
    const at = [5 + 31 * ((i % across) + 0.5) + d.between(-1.5, 1.5), from + 31 * Math.floor(i / across) + d.between(-1.5, 1.5), 0] as const // prettier-ignore
    world.add({ at, radius: R, mass: massOf(i) })
  }
}

export const falls = (balls: number, seed = 3): Scene => ({
  build(withCrowds) {
    const world = cup(withCrowds, widthFor(balls))
    fill(world, balls, widthFor(balls), seed)
    return world
  },
})
/** Lies until step 360. Then a ball comes from above, one each quarter of a second. */
export const shot = (balls: number, speed: number): Scene => ({
  ...falls(balls),
  play(world, step) {
    if (step >= 360 && step % 60 === 0 && step < 600)
      world.add({
        at: [widthFor(balls) * (0.3 + 0.1 * ((step / 60) % 5)), 900, 0],
        velocity: [0.3, -speed, 0],
        radius: R,
        mass: 1,
      })
  },
})
/** Lies until step 360. Then the game moves a lid down into the pile, 0.72 m in a second, and up again. */
export const pressed = (balls: number, until = 720): Scene => ({
  build(withCrowds) {
    const world = falls(balls).build(withCrowds)
    const width = widthFor(balls)
    world.put(solid('lid', wall([[8, 800], [width - 8, 800]], 5, -40, 40), { motion: { is: 'slide', along: [0, -1, 0] } })) // prettier-ignore
    return world
  },
  play(world, step) {
    const at = world.moved('lid')
    if (step >= 360 && step < until) world.aim('lid', at + 3)
    else if (step >= until && at > 3) world.aim('lid', at - 3)
  },
})
/** 40 balls fall into a box, one each quarter of a second. As in test/piles.test.ts. */
export function drops(seed: number, sizes: readonly number[]): Scene {
  const [wide, high] = [300, 600]
  let d = dice(seed)
  return {
    build(withCrowds) {
      d = dice(seed)
      const world = make(withCrowds)
      world.gravity = [0, -9.81, 0]
      world.ballBounce = 0.3
      world.put(solid('box', wall([[0, high + 200], [0, 0], [wide, 0], [wide, high + 200]], 2, -40, 40), { bounce: 0.3 })) // prettier-ignore
      return world
    },
    play(world, step) {
      if (step % 60 !== 0 || step >= 60 * 40) return
      const radius = d.pick([...sizes])
      const at = [d.between(30, wide - 30), high, 0] as const
      if (world.isFree(at, radius)) world.add({ at, radius, mass: 0.08 * ((radius / R) * (radius / R)) })
    },
  }
}
/** A funnel that ends above two flippers, which shoot into the pile again and again. */
export const shaken = (balls: number): Scene => ({
  build(withCrowds) {
    const world = make(withCrowds)
    world.gravity = SLOPE
    world.put(floor(-250, -120, 250, 1520))
    world.put(solid('sides', wall([[-90, 100], [-200, 190], [-200, 1500], [200, 1500], [200, 190], [90, 100]], 5, 0, 80))) // prettier-ignore
    world.put(solid('stop', wall([[-30, 40], [30, 40]], 5, 0, 80))) // prettier-ignore
    world.put(flipper('left', -85, 95, 1))
    world.put(flipper('right', 85, 95, -1))
    const d = dice(balls)
    for (let i = 0; i < balls; i++) world.add(state([-140 + (i % 9) * 34 + d.between(-2, 2), 200 + Math.floor(i / 9) * 34, R]))
    return world
  },
  play(world, step) {
    world.power('left', step >= 240 && step % 60 < 30)
    world.power('right', step >= 240 && step % 60 < 30)
  },
})

/** How deep two balls are in each other, or one is in or behind a side of the cup, in m. */
export function deepest(world: World, width = 0): number {
  const balls = ballsOf(world).filter(({ outline }) => !outline)
  let deep = 0
  balls.forEach((a, i) => {
    for (let k = 0; k < i; k++) {
      const b = balls[k]!
      const [x, y, z, reach] = [a.x - b.x, a.y - b.y, a.z - b.z, a.radius + b.radius]
      if (Math.abs(x) < reach && Math.abs(y) < reach) deep = Math.max(deep, reach - Math.sqrt(x * x + y * y + z * z))
    }
    if (width > 0 && a.y < 5.9) deep = Math.max(deep, 0.005 + a.radius - Math.min(a.x, a.y, width / 1000 - a.x))
  })
  return deep
}

/** All that the balls have, in J. Gravity still owes a ball a part of its push, see finishForces(). */
export function energyIn(world: World): number {
  const { gravityX, gravityY, gravityZ } = solverOf(world)
  let sum = 0
  for (const { x, y, z, vx, vy, vz, wx, wy, wz, mass, inverseInertia, owed } of ballsOf(world))
    sum +=
      mass *
        ((vx * vx + vy * vy + vz * vz) / 2 -
          gravityX * (x - owed * vx) -
          gravityY * (y - owed * vy) -
          gravityZ * (z - owed * vz)) +
      (wx * wx + wy * wy + wz * wz) / inverseInertia / 2
  return sum
}
