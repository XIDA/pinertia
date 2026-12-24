// A ball that lies on a round hole, like an egg in its cup, touches the whole rim at once. It must rest there and never sink in.
// Shots cannot find this fault, because the ball sinks slowly: here the test waits.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape, Solid, XYZ } from '../src/index.ts'
import { reference } from '../src/testing/reference.ts'
import { open, R, SLOPE, solid, state, STEP } from './support.ts'

const TOP = 20
const THICK = 3
const SECONDS = process.env['LONG'] ? 60 : 5
const LEVEL: XYZ = [0, 0, -9.81]

function cup(hole: number, start = 0, sweep = 360): Shape {
  return { is: 'arc', at: [0, 0], radius: hole + THICK, start, sweep, thick: 2 * THICK, bottom: 0, top: TOP }
}

/** Puts a ball on the hole and waits. Returns how deep it was in the cup at most, in mm. */
function deepest(shape: Shape, hole: number, gravity: XYZ, more: Partial<Solid> = {}, turn = 0): number {
  const physics = open([solid('cup', shape, more)], gravity)
  physics.add(state([0, 0, TOP + Math.sqrt(R * R - hole * hole) + 0.05]))
  const distance = reference(shape)
  let deep = 0
  for (let k = 1; k < SECONDS / STEP; k++) {
    if (turn) physics.aim('cup', k * turn)
    physics.step()
    const { x, y, z } = physics.balls[0]!
    deep = Math.max(deep, R - distance([x, y, z]))
    assert.ok(z > TOP, `the ball fell through a hole of ${2 * hole} mm after ${(k * STEP).toFixed(1)} s`)
  }
  physics.free()
  return deep
}

for (const [name, gravity] of [
  ['level', LEVEL],
  ['sloped', SLOPE],
] as const) {
  test(`a ball rests on the rim of a hole, on a ${name} table`, () => {
    for (const hole of [6, 10, 12, 12.5, 13, 13.25, 13.4]) {
      const deep = deepest(cup(hole), hole, gravity)
      assert.ok(deep < 0.011, `hole of ${2 * hole} mm: ${deep.toFixed(3)} mm deep`)
    }
  })
}

test('a ball rests on the rim of a hole that turns', () => {
  const motion = { is: 'turn', at: [0, 0, 0], axis: [0, 0, 1] } as const
  for (const turn of [0.5, -5]) {
    const deep = deepest(cup(12), 12, SLOPE, { motion }, turn)
    assert.ok(deep < 0.02, `${turn} degrees per step: ${deep.toFixed(3)} mm deep`)
  }
})

test('a ball rests on a rim that is open on one side', () => {
  // The search leaps from beside the open end onto the rim. It must look where it lands, or the ball lies too deep.
  for (const [start, sweep] of [
    [-225, 270],
    [-190, 200],
  ] as const) {
    const deep = deepest(cup(12, start, sweep), 12, SLOPE)
    assert.ok(deep < 0.011, `${sweep} degrees: ${deep.toFixed(3)} mm deep`)
  }
})
