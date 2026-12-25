// Saves of a table with everything on it, for tests that break them.
import assert from 'node:assert/strict'
import type { Solid, World } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { flipper, floor, open, post, R, run, runToHit, SLOPE, sensor, solid, state, wall } from './support.ts'

const table = (): Solid[] => [
  floor(),
  flipper('bat', 0, 0, 1),
  solid('stop', wall([[-20, 0], [-20, 120]])),
  solid('door', wall([[200, 0], [240, 0]]), { motion: { is: 'slide', along: [0, 1, 0] } }),
  solid('lift', wall([[0, 300], [40, 300]]), { motion: { is: 'carried', at: [0, 300, 0] } }),
  solid('gate', post(-200, 300, 20), { decide: () => 'pass' }),
  pushed('pin', [0, 500], box(-10, -10, 10, 10), { r: 2, weight: 1, brake: 0.05, within: box(-300, 400, 300, 700) }),
  solid('spinner', wall([[260, 300], [340, 300]]), { motion: { is: 'hinge', at: [300, 300, 0], tipBrake: 0.05 } }),
  solid('wheel', wall([[280, 500], [320, 500]]), { motion: { is: 'turn', at: [300, 500, 0] } }),
  pushed('crate', [300, 530.5], box(-10, -20, 10, 20), { weight: 1, brake: 0.05, within: box(200, 450, 400, 700) }),
  solid('post', post(371, 530, 40)),
] // prettier-ignore

/** Something is in every list of its save. */
export function full(steps = 60): World {
  const world = open([...table(), sensor('eye', post(-100, 200, 40))], SLOPE, 9)
  world.power('bat', true)
  run(world, steps)
  world.add(state([10, 40, R]))
  world.add({ ...state([-200, 300 - 20 - R - 1, R], [0, 0.4, 0]), tag: 'blue', ignores: ['red'] })
  world.add(state([-100, 200, R]))
  world.hold(world.add({ ...state([100, 200, R]), tag: 'red' }), true)
  world.add(state([0, 470, R], [0, 0.5, 0]))
  world.add(state([330, 330, R], [0, -2, 0]))
  for (let i = 0; i < 20; i++) {
    world.pull('crate', [1, -2, 0])
    world.aim('wheel', world.moved('wheel') + 0.5)
    run(world, 1)
  }
  world.remove(world.add(state([400, 400, R])))
  world.switch('stop', false)
  world.switch('stop', true)
  world.aim('door', world.moved('door') + 1)
  world.carry('lift', { at: [1, 300], angle: 2 })
  world.aim('wheel', world.moved('wheel') + 1)
  world.power('bat', false, 0.4)
  world.pull('pin', [0.1, 0.2, 0])
  return world
}

/** All that a game can see. */
export const seen = (world: World): unknown => [
  world.save(),
  [world.balls, world.hits, world.crossings, world.touches, world.ballHits, world.freed, world.strained, world.gravity],
  ['bat', 'door', 'lift', 'pin'].map((id) => [world.moved(id), world.blocked(id)]),
]

/** One that is in the middle of a game, with a hit in its last step. */
export function other(): World {
  const world = open([...table(), sensor('eye', post(-100, 200, 40))], [0, 0, -9.81], 9)
  world.add(state([220, 60, R], [0, -3, 0]))
  assert.ok(runToHit(world))
  return world
}

type Place = readonly [holder: Record<string | number, unknown>, key: string | number, path: string]
export function placesIn(value: unknown, path = ''): Place[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, one]): Place[] => [
    [value as Record<string, unknown>, key, `${path}.${key}`],
    ...placesIn(one, `${path}.${key}`),
  ])
}

/** A copy in which the value at this place is another one. Undefined takes it away. */
export function copyWith(whole: unknown, place: number, change: (right: unknown) => unknown): { data: unknown; name: string } {
  const data = JSON.parse(JSON.stringify(whole))
  const [holder, key, path] = placesIn(data)[place]!
  const right = holder[key]
  const value = change(right)
  if (value === undefined && Array.isArray(holder)) holder.splice(Number(key), 1)
  else holder[key] = value
  return { data, name: `${path} is ${value} and not ${right}` }
}
