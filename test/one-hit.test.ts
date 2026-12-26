// The laws of one hit of two balls, of any size, mass, bounce, and spin: what they have together stays, and full grip ends the sliding of their skins. No other test sees a friction that is too strong, because
// that gives no energy.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Ball, NewBall, World, XYZ } from '../src/index.ts'
import { cross, dot, plus, times, unit } from '../src/base/vectors.ts'
import { dice, open } from './support.ts'

const TURN = Math.PI / 180
/** A solid ball. */
const INERTIA = 0.4
const speedOf = ({ vx, vy, vz }: Ball): XYZ => [vx, vy, vz]
/** In radians each second. */
const spinOf = ({ sx, sy, sz }: Ball): XYZ => [sx * TURN, sy * TURN, sz * TURN]

interface Sums {
  readonly momentum: XYZ
  readonly turning: XYZ
  readonly energy: number
}
/** Of all balls, in meters and seconds. */
function sumsOf({ balls }: World): Sums {
  let [momentum, turning, energy]: [XYZ, XYZ, number] = [[0, 0, 0], [0, 0, 0], 0] // prettier-ignore
  for (const ball of balls) {
    const { x, y, z, mass, radius } = ball
    const [speed, spin] = [speedOf(ball), spinOf(ball)]
    const inertia = INERTIA * mass * (radius / 1000) ** 2
    momentum = plus(momentum, speed, mass)
    turning = plus(plus(turning, cross([x / 1000, y / 1000, z / 1000], speed), mass), spin, inertia)
    energy += (mass * dot(speed, speed) + inertia * dot(spin, spin)) / 2
  }
  return { momentum, turning, energy }
}
const farthest = (a: XYZ, b: XYZ): number => Math.max(...a.map((one, i) => Math.abs(one - b[i]!)))

/** Two balls alone, without gravity, until they have hit each other. Gives what they had before that step, and after it. */
function hit(
  pair: readonly NewBall[],
  bounce: number,
  grip: number,
): { readonly before: Sums; readonly after: Sums; readonly world: World } {
  const world = open([], [0, 0, 0], 2)
  world.ballBounce = bounce
  world.ballGrip = grip
  for (const ball of pair) world.add(ball)
  for (let step = 0; step < 200; step++) {
    const before = sumsOf(world)
    world.step()
    if (world.ballHits.length > 0) return { before, after: sumsOf(world), world }
  }
  throw new Error('They have not met.')
}

test('a hit keeps the momentum and the turning momentum of both, and gives no energy', () => {
  let slowed = 0
  for (let seed = 0; seed < 1500; seed++) {
    const d = dice(seed)
    const radii = [d.between(3, 30), d.between(3, 30)] as const
    const way = d.direction()
    const speed = d.between(1, 30)
    // It flies past the middle of the other one by up to 0.9 of their reach.
    const beside = times(unit(cross(way, d.direction())), 0.9 * d.next() * (radii[0] + radii[1]))
    const from = plus(beside, way, -(radii[0] + radii[1] + d.between(1, 40)))
    const spin = (): XYZ => [d.between(-3000, 3000), d.between(-3000, 3000), d.between(-3000, 3000)]
    const drift = times(d.direction(), d.between(0, 5))
    const pair = [
      { at: from, velocity: plus(drift, way, speed), spin: spin(), radius: radii[0], mass: d.between(0.1, 10) },
      { at: [0, 0, 0], velocity: drift, spin: spin(), radius: radii[1], mass: d.between(0.1, 10) },
    ] as const
    const { before, after } = hit(pair, d.pick([0, 1, d.next()]), d.pick([1, d.next()]))
    // The largest numbers are about 300 kg m/s and 70 J in balls of mass 1.
    assert.ok(farthest(after.momentum, before.momentum) < 1e-11, `seed ${seed}: momentum`)
    assert.ok(farthest(after.turning, before.turning) < 1e-11, `seed ${seed}: turning momentum`)
    assert.ok(after.energy < before.energy * (1 + 1e-12), `seed ${seed}: ${after.energy - before.energy} J from nothing`)
    if (after.energy < 0.99 * before.energy) slowed++
  }
  assert.ok(slowed > 500, `only ${slowed} hits took energy`)
})

test('with full grip, the skins of two balls that met head on slide no more', () => {
  const slideOf = ([a, b]: readonly Ball[]): number =>
    // Along the skin at the touch: the way that each middle goes, and the way that its spin adds there.
    Math.hypot(
      a!.vy - b!.vy + (a!.sz * a!.radius + b!.sz * b!.radius) * (TURN / 1000),
      a!.vz - b!.vz - (a!.sy * a!.radius + b!.sy * b!.radius) * (TURN / 1000),
    )
  let before = 0
  for (let seed = 0; seed < 500; seed++) {
    const d = dice(seed)
    const radii = [d.between(3, 30), d.between(3, 30)] as const
    const spin = (): XYZ => [d.between(-3000, 3000), d.between(-3000, 3000), d.between(-3000, 3000)]
    const pair = [
      { at: [-radii[0] - radii[1] - d.between(1, 40), 0, 0], velocity: [d.between(10, 30), 0, 0], spin: spin(), radius: radii[0], mass: d.between(0.1, 10) }, // prettier-ignore
      { at: [0, 0, 0], velocity: [0, 0, 0], spin: spin(), radius: radii[1], mass: d.between(0.1, 10) },
    ] as const
    const of = (grip: number): number => slideOf(hit(pair, 0.8, grip).world.balls)
    assert.ok(of(1) < 1e-9, `seed ${seed}: they slide with ${of(1)} m/s`)
    before = Math.max(before, of(0))
  }
  assert.ok(before > 1, `without grip, they slide with ${before} m/s at most`)
})
