// A save may come from a disk, a network, or a person who has changed it. A broken one is refused, and the world stays as it was.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { SavedWorld, Solid, World } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, flipper, floor, open, post, R, run, runToHit, SLOPE, sensor, solid, state, wall } from './support.ts'

const table = (): Solid[] => [
  floor(),
  flipper('bat', 0, 0, 1),
  solid('stop', wall([[-20, 0], [-20, 120]])),
  solid('door', wall([[200, 0], [240, 0]]), { motion: { is: 'slide', along: [0, 1, 0] } }),
  solid('lift', wall([[0, 300], [40, 300]]), { motion: { is: 'carried', at: [0, 300, 0] } }),
  solid('gate', post(-200, 300, 20), { decide: () => 'pass' }),
  pushed('pin', [0, 500], box(-10, -10, 10, 10), { r: 2, weight: 1, brake: 0.05, within: box(-300, 400, 300, 700) }),
] // prettier-ignore

/** Something is in every list of its save. */
function full(): World {
  const world = open([...table(), sensor('eye', post(-100, 200, 40))], SLOPE, 9)
  world.power('bat', true)
  run(world, 60)
  world.add(state([10, 40, R]))
  world.add({ ...state([-200, 300 - 20 - R - 1, R], [0, 0.4, 0]), tag: 'blue', ignores: ['red'] })
  world.add(state([-100, 200, R]))
  world.hold(world.add({ ...state([100, 200, R]), tag: 'red' }), true)
  world.add(state([0, 470, R], [0, 0.5, 0]))
  run(world, 20)
  world.remove(world.add(state([400, 400, R])))
  world.switch('stop', false)
  world.switch('stop', true)
  world.aim('door', world.moved('door') + 1)
  world.carry('lift', { at: [1, 300], angle: 2 })
  world.power('bat', false, 0.4)
  world.pull('pin', [0.1, 0.2, 0])
  return world
}

/** All that a game can see. */
const seen = (world: World): unknown => [
  world.save(),
  [world.balls, world.hits, world.crossings, world.touches, world.ballHits, world.freed, world.strained, world.gravity],
  ['bat', 'door', 'lift', 'pin'].map((id) => [world.moved(id), world.blocked(id)]),
]

/** One that is in the middle of a game, with a hit in its last step. */
function other(): World {
  const world = open([...table(), sensor('eye', post(-100, 200, 40))], [0, 0, -9.81], 9)
  world.add(state([220, 60, R], [0, -3, 0]))
  assert.ok(runToHit(world))
  return world
}

type Place = readonly [holder: Record<string | number, unknown>, key: string | number, path: string]
function placesIn(value: unknown, path = ''): Place[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, one]): Place[] => [
    [value as Record<string, unknown>, key, `${path}.${key}`],
    ...placesIn(one, `${path}.${key}`),
  ])
}

test('a save with one broken value is refused as a whole, or it is one that can be played', () => {
  const saved = full().save()
  const text = JSON.stringify(saved.data)
  let target = other()
  let before = seen(target)
  const places = placesIn(JSON.parse(text))
  assert.ok(places.length > 400, `${places.length} values`)
  let [refused, taken] = [0, 0]
  const d = dice(7)
  const broken = [undefined, null, {}, [], 'x', true, -1, 0.5, 7, 1e9]
  for (let i = 0; i < places.length; i++)
    for (const value of process.env['LONG'] ? broken : [d.pick(broken), d.pick(broken)]) {
      const data = JSON.parse(text)
      const [holder, key, path] = placesIn(data)[i]!
      const name = `${path} is ${JSON.stringify(value)}`
      if (value === undefined && Array.isArray(holder)) holder.splice(Number(key), 1)
      else holder[key] = value
      try {
        target.load({ ...saved, data } satisfies SavedWorld)
      } catch (error) {
        assert.equal((error as { code?: string }).code, 'wrong-save', `${name}: ${(error as Error).stack}`)
        assert.deepEqual(seen(target), before, name)
        refused++
        continue
      }
      taken++
      try {
        run(target, 3)
      } catch (error) {
        assert.equal((error as { code?: string }).code, 'lost-number', `${name}: ${(error as Error).stack}`)
      }
      target = other()
      before = seen(target)
    }
  assert.ok(refused > places.length / 2 && taken > 100, `${refused} refused, ${taken} taken`)
})
