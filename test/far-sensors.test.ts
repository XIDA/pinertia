// A ball that is far from every sensor asks none of them until it has gone that far. Here, the same game is played in a second world that always
// asks all of them, and both must report the same.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, World, XYZ } from '../src/index.ts'
import type { Sensors } from '../src/world/sensors.ts'
import { box } from './pushed-shapes.ts'
import { dice, floor, open, post, R, run, solid, state, wall } from './support.ts'

const GAMES = process.env['LONG'] ? 200 : 12
const STEPS = 600
const IDS = ['a', 'b', 'c', 'd', 'e']

/** Forgets how far each ball is from the sensors. */
const forget = (world: World): void => (world as unknown as { sensors: Sensors })['sensors']['lookAgain']()

const sensorAt = (id: string, [x, y]: XYZ, r: number, isMoving: boolean): Solid =>
  solid(id, post(x, y, r), { sensor: true, ...(isMoving && { motion: { is: 'slide', along: [1, 0, 0] } }) })

/** Returns how many hits of sensors there were. */
function play(seed: number): number {
  const d = dice(seed)
  const room = solid('room', wall([...box(-200, 0, 200, 600), [-200, 0]], 5, 0, 80), { bounce: 0.8 })
  const worlds = [0, 1].map(() => open([floor(), room], [0, 0, -9.81], 9))
  const both = (act: (world: World) => unknown): void => {
    const [first, second] = worlds.map(act)
    assert.deepEqual(first, second)
  }
  const place = (): XYZ => [d.between(-180, 180), d.between(20, 580), R]
  const put = (id: string): void => {
    const sensor = sensorAt(id, place(), d.between(5, 40), d.next() < 0.1)
    both((world) => world.put(sensor))
  }
  for (const id of IDS) put(id)
  for (let i = 0; i < 6; i++) {
    const ball = state([-150 + i * 60, d.between(300, 500), R], [d.between(-3, 3), d.between(-3, 3), 0])
    both((world) => world.add(ball))
  }
  const on = new Set(IDS)
  let saves = worlds.map((world) => world.save())
  let seen = 0
  for (let i = 0; i < STEPS; i++) {
    const id = d.pick(IDS)
    const ball = d.pick(worlds[0]!.balls).id
    const what = d.next()
    if (what < 0.01) {
      put(id)
      // The old save fits only a world with the old solids.
      saves = worlds.map((world) => world.save())
    } else if (what < 0.03) {
      if (!on.delete(id)) on.add(id)
      both((world) => world.switch(id, on.has(id)))
    } else if (what < 0.05) {
      const to = state(place(), [d.between(-3, 3), d.between(-3, 3), 0])
      if (worlds[0]!.isFree(to.at, R, ball)) both((world) => world.place(ball, to))
    } else if (what < 0.055) saves = worlds.map((world) => world.save())
    else if (what < 0.06) worlds.forEach((world, k) => world.load(saves[k]!))
    else if (what < 0.12) {
      const by: XYZ = [d.between(-2, 2), d.between(-2, 2), 0]
      both((world) => world.push(ball, by))
    }
    forget(worlds[1]!)
    both((world) => world.step())
    both((world) => world.hits)
    both((world) => world.save())
    seen += worlds[0]!.hits.filter(({ solid: hit }) => IDS.includes(hit)).length
  }
  return seen
}

test('a ball that skips the far sensors enters and leaves each of them like a ball that asks all of them', () => {
  let seen = 0
  for (let seed = 0; seed < GAMES; seed++) seen += play(seed)
  assert.ok(seen > 20 * GAMES, `only ${seen} times into or out of a sensor`)
})

test('a ball that stands still meets a sensor that a loaded save switches on again', () => {
  const world = open([sensorAt('a', [100, 0, 0], 5, false)])
  const ball = world.add(state([0, 0, R]))
  run(world, 5)
  const saved = world.save()
  world.switch('a', false)
  run(world, 5)
  world.load(saved)
  world.push(ball, [2, 0, 0])
  assert.deepEqual(run(world, 30).map(({ what, solid: hit }) => `${what} ${hit}`), ['enter a', 'leave a']) // prettier-ignore
})
