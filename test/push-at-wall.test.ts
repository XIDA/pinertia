// A new speed toward something that a ball or a pushed solid already touches is a hit like any other: it bounces.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Bounce, Solid, World, XYZ } from '../src/index.ts'
import { shareAt, largestShare, lossOf } from '../src/base/rubber.ts'
import { box, LEVEL, pushed } from './pushed-shapes.ts'
import { dice, floor, open, R, solid, state, STEP, wall } from './support.ts'

const BOUNCES: readonly Bounce[] = [0.3, 0.8, 1, { slow: 0.8, fast: 0.4 }]
const GAMES = 300
/** It leans toward both walls, so a ball stays in their corner. */
const LEAN: XYZ = [-1, -1.11, -9.7]

const low = (bounce: Bounce, grip: number): Solid => solid('low', wall([[-400, -5], [400, -5]]), { bounce, grip }) // prettier-ignore
const left = (bounce: Bounce, grip: number): Solid => solid('left', wall([[-5, -400], [-5, 400]]), { bounce, grip }) // prettier-ignore

/** What comes back of a speed, by the law of the bounce. */
const back = (bounce: Bounce, speed: number): number => shareAt(largestShare(bounce), lossOf(bounce), speed) * speed

/** A ball that came to rest against these solids. */
function atRest(solids: readonly Solid[], gravity: XYZ, at: XYZ): World {
  const world = open([{ ...floor(), grip: solids[0]!.grip! }, ...solids], gravity)
  world.add(state(at))
  for (let i = 0; i < 480; i++) world.step()
  const [{ vx, vy, vz }] = world.balls as [World['balls'][number]]
  assert.ok(Math.hypot(vx, vy, vz) < 1e-3, 'it lies still')
  return world
}

test('off a wall, at any angle and speed', () => {
  const d = dice(1)
  for (let game = 0; game < GAMES; game++) {
    const bounce = d.pick(BOUNCES)
    const world = atRest([low(bounce, 0)], [0, -1.11, -9.7], [0, R, R])
    const [along, toward] = [d.between(-3, 3), d.between(0.06, 3)]
    // Now nothing but the push moves it, so the numbers are exact.
    world.gravity = LEVEL
    world.push(world.balls[0]!.id, [along, -toward, 0])
    world.step()
    const { vx, vy } = world.balls[0]!
    assert.ok(Math.abs(vx - along) < 1e-9 && Math.abs(vy - back(bounce, toward)) < 1e-9, `game ${game}: ${vx} ${vy}`)
    assert.deepEqual(world.hits.map(({ solid, speed }) => [solid, Math.abs(speed - toward) < 1e-9]), [['low', true]]) // prettier-ignore
  }
})

test('out of a corner, off both walls', () => {
  const d = dice(2)
  for (let game = 0; game < GAMES; game++) {
    const bounce = d.pick(BOUNCES)
    const world = atRest([low(bounce, 0), left(bounce, 0)], LEAN, [R, R, R])
    const [x, y] = [d.between(0.06, 3), d.between(0.06, 3)]
    world.gravity = LEVEL
    world.push(world.balls[0]!.id, [-x, -y, 0])
    world.step()
    const { vx, vy } = world.balls[0]!
    assert.ok(Math.abs(vx - back(bounce, x)) < 1e-9 && Math.abs(vy - back(bounce, y)) < 1e-9, `game ${game}: ${vx} ${vy}`)
  }
})

test('a new speed at its own place is the same as a push', () => {
  const d = dice(4)
  for (let game = 0; game < GAMES; game++) {
    const bounce = d.pick(BOUNCES)
    const world = atRest([low(bounce, 0), left(bounce, 0)], LEAN, [R, R, R])
    const [x, y] = [d.between(0.06, 3), d.between(0.06, 3)]
    world.gravity = LEVEL
    const [{ id, ...ball }] = world.balls as [World['balls'][number]]
    world.place(id, state([ball.x, ball.y, ball.z], [-x, -y, 0]))
    world.step()
    const { vx, vy } = world.balls[0]!
    assert.ok(Math.abs(vx - back(bounce, x)) < 1e-9 && Math.abs(vy - back(bounce, y)) < 1e-9, `game ${game}: ${vx} ${vy}`)
  }
})

test('a solid that was pressed into a corner bounces out of it', () => {
  const d = dice(5)
  for (let game = 0; game < GAMES; game++) {
    const bounce = d.pick(BOUNCES)
    const options = { mass: d.pick([0.2, 1, 5]), more: { bounce, grip: 0 } }
    const world = open([low(bounce, 0), left(bounce, 0), pushed('crate', [25, 25], box(-20, -20, 20, 20), options)], LEVEL)
    for (let i = 0; i < 60; i++) {
      world.pull('crate', [-3, -3, 0])
      world.step()
    }
    const [x, y] = [d.between(0.06, 3), d.between(0.06, 3)]
    world.push('crate', [-x, -y, 0])
    world.step()
    const [vx, vy] = world.where('crate').velocity
    assert.ok(Math.abs(vx - back(bounce, x)) < 1e-9 && Math.abs(vy - back(bounce, y)) < 1e-9, `game ${game}: ${vx} ${vy}`)
  }
})

test('on a slope, with grip, and with a push that also lifts it', () => {
  const d = dice(3)
  for (let game = 0; game < GAMES; game++) {
    const bounce = d.pick(BOUNCES)
    const gravity: XYZ = [d.between(-3, 0), d.between(-3, -0.1), d.between(-10, -6)]
    const world = atRest([low(bounce, 0.2), left(bounce, 0.2)], gravity, [R, R, R])
    const [x, y, up] = [d.between(0, 2), d.between(0.2, 3), d.pick([0, d.between(0, 1.5)])]
    world.push(world.balls[0]!.id, [d.pick([-1, 1]) * x, -y, up])
    world.step()
    const { vy } = world.balls[0]!
    // At most, the grip of the other wall and of the floor take or give 0.2 of what they turned around, and gravity pushes for a step and a half.
    const [grip, pull] = [0.2 * (2 * x + 0.5), -gravity[1] * 1.5 * STEP]
    assert.ok(vy > back(bounce, y) - grip - pull && vy < back(bounce, y) + grip + pull, `game ${game}: ${vy} of ${y}`)
  }
})

test('two balls that lie on each other part like two that meet', () => {
  const world = open([floor(), low(0.8, 0.2)], [0, -1.11, -9.7], 2)
  const [first, second] = [world.add(state([0, R, R])), world.add(state([0, 3 * R, R]))]
  for (let i = 0; i < 480; i++) world.step()
  world.gravity = LEVEL
  world.push(first, [0, 1, 0])
  world.step()
  const [a, b] = [world.ball(first)!.vy, world.ball(second)!.vy]
  // The momentum stays but for the grip of the floor, and the bounce of balls says how fast they part.
  assert.ok(Math.abs(b - a - world.ballBounce) < 0.02 && Math.abs(a + b - 1) < 0.02, `${a} ${b}`)
})

test('a soft push does not wake what lies still', () => {
  const world = atRest([low(0.8, 0.2), left(0.8, 0.2)], LEAN, [R, R, R])
  world.push(world.balls[0]!.id, [-0.03, -0.03, 0])
  for (let i = 0; i < 24; i++) world.step()
  assert.ok(Math.hypot(world.balls[0]!.vx, world.balls[0]!.vy) < 1e-6)
})

test('many small pushes are as good as one', () => {
  const d = dice(6)
  for (let game = 0; game < GAMES; game++) {
    const bounce = d.pick(BOUNCES)
    const [x, y] = [d.between(0.1, 3), d.between(0.1, 3)]
    // None of them alone is a hit.
    const pieces = Math.ceil(Math.hypot(x, y) / d.between(0.001, 0.049))
    const kind = d.pick(['ball', 'ball at its own place', 'crate'])
    let world: World
    if (kind === 'crate') {
      world = open([low(bounce, 0), left(bounce, 0), pushed('crate', [25, 25], box(-20, -20, 20, 20), { more: { bounce, grip: 0 } })], LEVEL) // prettier-ignore
      for (let i = 0; i < 60; i++) {
        world.pull('crate', [-3, -3, 0])
        world.step()
      }
    } else world = atRest([low(bounce, 0), left(bounce, 0)], LEAN, [R, R, R])
    world.gravity = LEVEL
    for (let i = 1; i <= pieces; i++) {
      if (kind === 'crate') world.push('crate', [-x / pieces, -y / pieces, 0])
      else if (kind === 'ball') world.push(world.balls[0]!.id, [-x / pieces, -y / pieces, 0])
      else {
        const [{ id, ...ball }] = world.balls as [World['balls'][number]]
        world.place(id, state([ball.x, ball.y, ball.z], [(-x * i) / pieces, (-y * i) / pieces, 0]))
      }
    }
    world.step()
    const [vx, vy] = kind === 'crate' ? world.where('crate').velocity : [world.balls[0]!.vx, world.balls[0]!.vy]
    assert.ok(Math.abs(vx - back(bounce, x)) < 1e-9 && Math.abs(vy - back(bounce, y)) < 1e-9, `game ${game}, ${pieces} times a ${kind}: ${vx} ${vy}`) // prettier-ignore
  }
})

test('small pushes against a wall in each step make nothing jump', () => {
  const world = atRest([low(0.8, 0.2), left(0.8, 0.2)], LEAN, [R, R, R])
  for (let i = 0; i < 240; i++) {
    world.push(world.balls[0]!.id, [-0.03, -0.03, 0])
    world.step()
    assert.ok(Math.hypot(world.balls[0]!.vx, world.balls[0]!.vy) < 1e-3, `step ${i}`)
  }
})
