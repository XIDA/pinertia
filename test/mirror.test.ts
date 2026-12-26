// Left is as good as right: a table and its mirror image play the same game, to the last bit. A lost sign, or an order that depends on the place, shows here at once.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Solid, World, XY, XYZ } from '../src/index.ts'
import { dice, flipper, open, R, SLOPE, solid, wall } from './support.ts'

const WIDE = 250
const STEPS = 600

/** A table with bars, two flippers, and three balls. With `side` -1, all of it is the other way around. `grip` is that of the floor. */
function table(seed: number, side: 1 | -1, grip = 0.2): World {
  const d = dice(seed)
  const at = (x: number, y: number): XY => [side * x, y]
  const bars = Array.from({ length: d.pick([4, 12, 30]) }, (_, i) => {
    const [x, y] = [d.between(-200, 200), d.between(180, 700)]
    const path = [at(x, y), at(x + d.between(-60, 60), y + d.between(-60, 60))]
    return solid(`bar ${i}`, wall(path, d.between(2, 8)), { bounce: d.pick([0, 0.5, 0.9]), grip: d.pick([0, 0.2, 0.8]) })
  })
  const room = [at(-WIDE, -200), at(-WIDE, 800), at(WIDE, 800), at(WIDE, -200), at(-WIDE, -200)]
  // Around the same axis in both tables, so its stops change their sign.
  const bat = (id: string, x: number, to: 1 | -1): Solid =>
    flipper(id, x, 60, to, { axis: [0, 0, 1], stops: [to * -25, to * 25] })
  const bats = [bat('left', side * -90, side), bat('right', side * 90, side === 1 ? -1 : 1)]
  // With the same corners, its seam lies in the mirror, too.
  const outline = [at(-WIDE, -200), at(WIDE, -200), at(WIDE, 800), at(-WIDE, 800)]
  const ground = solid('floor', { is: 'floor', z: 0, outline }, { grip })
  const world = open([ground, solid('room', wall(room, 5, 0, 60)), ...bars, ...bats], SLOPE, 3)
  for (let i = 0; world.balls.length < 3; i++) {
    const place: XYZ = [side * d.between(-220, 220), d.between(150, 780), R]
    // An axis lies in the mirror or across it: a turn around x stays, and the two others turn the other way.
    const spin: XYZ = [d.between(-900, 900), side * d.between(-900, 900), side * d.between(-900, 900)]
    const velocity: XYZ = [side * d.between(-3, 3), d.between(-3, 3), 0]
    if (world.isFree(place, R)) world.add({ at: place, velocity, spin })
    assert.ok(i < 500, 'no room')
  }
  return world
}

/** All that differs from the mirror image after one of the steps. */
function firstDifference(seed: number, grip?: number): string {
  const [one, other] = [table(seed, 1), table(seed, -1, grip)]
  for (let step = 0; step < STEPS; step++) {
    for (const world of [one, other]) {
      if (step % 60 === 0) for (const id of ['left', 'right']) world.power(id, step % 120 === 0)
      world.step()
    }
    for (const [i, a] of one.balls.entries()) {
      const b = other.balls[i]!
      for (const [name, sign] of [
        ['x', -1],
        ['y', 1],
        ['z', 1],
        ['vx', -1],
        ['vy', 1],
        ['vz', 1],
        ['sx', 1],
        ['sy', -1],
        ['sz', -1],
      ] as const)
        // prettier-ignore
        if (a[name] !== sign * b[name]) return `step ${step}, ball ${a.id}, ${name}: ${a[name]} and ${sign * b[name]}`
    }
  }
  return ''
}

test('a table and its mirror image play the same game to the last bit', () => {
  for (let seed = 0; seed < 20; seed++) assert.equal(firstDifference(seed), '', `seed ${seed}`)
})

test('the comparison sees a floor with a hair more grip', () => {
  for (let seed = 0; seed < 20; seed++) assert.notEqual(firstDifference(seed, 0.2001), '', `seed ${seed}`)
})
