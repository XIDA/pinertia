// The judge tells when a moving solid went into a pushed one, where the solver lets them through each other: nobody would notice it otherwise.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, Shape, World, XYZ } from '../src/index.ts'
import { Watch } from '../src/testing.ts'
import { dice, open, solid, wall } from './support.ts'

const puck = () =>
  solid('puck', { is: 'block', corners: [[100, 0]], round: 5, top: 20 }, {
    motion: { is: 'pushed', at: [100, 0, 0], mass: 1, brake: 0.3, within: [[0, -100], [300, -100], [300, 100], [0, 100]] },
  }) // prettier-ignore
const door = (motion: Motion, shapes: Shape | readonly Shape[] = wall([[80, -20], [80, 20]], 2)) => solid('door', shapes, { motion }) // prettier-ignore

/** Moves the door by so far in 0.25 s. Says what the judge said, how far the puck went, and how often it was touched. */
function move(world: World, far: number): { fault: string | undefined; way: number; touches: number } {
  const watch = new Watch(world)
  let [fault, touches]: [string | undefined, number] = [undefined, 0]
  for (let step = 1; step <= 60; step++) {
    if (!world.blocked('door')) world.aim('door', (far * step) / 60)
    fault ??= watch.step()
    touches += world.pushedHits.length
  }
  return { fault, way: Math.hypot(world.where('puck').at[0] - 100, world.where('puck').at[1]), touches }
}
const FAULT = "door went into puck: only walls and arcs that move level push a 'pushed' solid"

test('a door that rises a little on its way goes through a pushed solid, and the judge says so', () => {
  const level = move(open([puck(), door({ is: 'slide', along: [1, 0, 0] })]), 30)
  assert.equal(level.fault, undefined)
  assert.ok(level.way > 10 && level.touches > 0, 'a level one pushes it')
  const rising = move(open([puck(), door({ is: 'slide', along: [Math.sqrt(1 - 0.001 ** 2), 0, 0.001] })]), 30)
  assert.deepEqual(rising, { fault: FAULT, way: 0, touches: 0 })
})

test('so does a floor that moves, and a gate that swings up', () => {
  const lift: Shape = { is: 'floor', outline: [[80, -20], [120, -20], [120, 20], [80, 20]], z: -10 } // prettier-ignore
  assert.equal(move(open([puck(), door({ is: 'slide', along: [0, 0, 1] }, lift)]), 25).fault, FAULT)
  assert.equal(move(open([puck(), door({ is: 'turn', at: [70, 0, 0], axis: [0, 1, 0] })]), 80).fault, FAULT)
})

test('it says nothing while they do not reach each other', () => {
  const lift: Shape = { is: 'floor', outline: [[80, -20], [120, -20], [120, 20], [80, 20]], z: -10 } // prettier-ignore
  // Up to the lower side of the puck, and not into it.
  assert.equal(move(open([puck(), door({ is: 'slide', along: [0, 0, 1] }, lift)]), 10).fault, undefined)
})

test('whatever moves into a pushed solid either pushes it or is told', () => {
  const { next, between } = dice(1)
  let [pushed, told] = [0, 0]
  for (let i = 0; i < 300; i++) {
    const tilt = next() < 0.5 ? 0 : between(0.01, 1.5)
    const slides = next() < 0.5
    const way: XYZ = slides ? [Math.cos(tilt), 0, Math.sin(tilt)] : [0, Math.sin(tilt), Math.cos(tilt)]
    const shape: Shape =
      next() < 0.7
        ? wall([[80, between(-20, -6)], [80, between(6, 20)]], between(1, 6)) // prettier-ignore
        : { is: 'arc', at: [60, 0], radius: 20, start: -90, sweep: 180, thick: between(1, 6), top: 40 }
    const motion: Motion = slides ? { is: 'slide', along: way } : { is: 'turn', at: [80, 60, 0], axis: way }
    const { fault, way: far, touches } = move(open([puck(), door(motion, shape)]), slides ? between(5, 30) : between(5, 40))
    assert.ok(!fault || (fault === FAULT && far === 0 && touches === 0), `${i}: ${fault}, ${far} mm`)
    if (fault) told++
    else if (far > 0) pushed++
    else if (tilt === 0) assert.ok(touches === 0, `${i}: touched and did not move`)
  }
  assert.ok(pushed > 40 && told > 40, `${pushed} pushed, ${told} told`)
})

const LIFT: Shape = { is: 'floor', outline: [[80, -20], [120, -20], [120, 20], [80, 20]], z: -10 } // prettier-ignore

test('it sees what goes through a pushed solid between two steps', () => {
  // The first step ends below the puck of 20 mm, and the second one above it.
  for (const motion of [
    { is: 'slide', along: [0, 0, 1] },
    { is: 'turn', at: [300, 0, 10], axis: [0, 1, 0] },
  ] as const) {
    const world = open([puck(), door(motion, LIFT)])
    const watch = new Watch(world)
    const ends = motion.is === 'slide' ? [5, 45] : [2, 14]
    const faults = ends.map((q) => {
      world.aim('door', q)
      return watch.step()
    })
    assert.deepEqual(faults, [undefined, FAULT], motion.is)
    assert.deepEqual(world.where('puck').at, [100, 0])
  }
})

test('0.55 mm deep is told, and what comes up to the lower side costs little to look at', () => {
  const deep = (far: number): { fault: string | undefined; roots: number } => {
    const world = open([puck(), door({ is: 'slide', along: [0, 0, 1] }, LIFT)])
    const watch = new Watch(world)
    world.aim('door', 10 + far)
    const { sqrt } = Math
    let roots = 0
    Math.sqrt = (x) => {
      roots++
      return sqrt(x)
    }
    try {
      return { fault: watch.step(), roots }
    } finally {
      Math.sqrt = sqrt
    }
  }
  assert.equal(deep(0.55).fault, FAULT)
  for (const far of [-0.1, 0, 0.01]) {
    const { fault, roots } = deep(far)
    assert.equal(fault, undefined, `${far} mm`)
    assert.ok(roots < 20_000, `${far} mm: ${roots} roots`)
  }
})
