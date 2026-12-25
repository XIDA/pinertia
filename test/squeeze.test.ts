// A ball that a moving solid presses against a wall gives one hit of each, not one for each time that the solver bounces it.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Hit, Solid, World } from '../src/index.ts'
import { box, pushed } from './pushed-shapes.ts'
import { floor, open, post, R, run, solid, state, STEP, wall } from './support.ts'

const upright = (x: number) => wall([[x, -60], [x, 60]], 5) // prettier-ignore

/** The gate goes on toward the wall, whatever is in its way. */
function squeeze(speed: number, steps: number, bounce = 0.5): Hit[][] {
  const physics = open([
    floor(),
    solid('wall', upright(60), { bounce }),
    solid('gate', upright(-60), { bounce, motion: { is: 'slide', along: [1, 0, 0] } }),
  ])
  physics.add(state([0, 3, R]))
  const seen: Hit[][] = []
  for (let i = 0; i < steps; i++) {
    physics.aim('gate', physics.moved('gate') + speed * 1000 * STEP)
    physics.step()
    seen.push([...physics.hits])
  }
  assert.ok(physics.blocked('gate'), 'the ball is squeezed at the end')
  return seen
}

test('a squeezed ball gives at most one hit for each solid and step, and none while it cannot move', () => {
  for (const speed of [0.14, 0.5, 2, 8])
    for (const bounce of [0.2, 0.5, 0.8]) {
      const what = `${speed} m/s, bounce ${bounce}`
      const steps = squeeze(speed, 480, bounce)
      for (const hits of steps)
        for (const id of ['gate', 'wall'])
          assert.ok(hits.filter(({ solid }) => solid === id).length <= 1, `${what}: ${hits.length} hits in one step`)
      assert.ok(steps.flat().length > 0, `${what}: the first touch counts`)
      assert.equal(steps.slice(-100).flat().length, 0, `${what}: the squeeze is silent`)
    }
})

test('after a squeeze, the same ball gives hits again', () => {
  const physics = open([
    floor(),
    solid('wall', upright(60)),
    solid('gate', upright(-60), { motion: { is: 'slide', along: [1, 0, 0] } }),
  ])
  const id = physics.add(state([0, 3, R]))
  const drive = (speed: number) => () => physics.aim('gate', physics.moved('gate') + speed * 1000 * STEP)
  run(physics, 240, drive(0.5))
  assert.ok(physics.blocked('gate'))
  run(physics, 60, drive(-0.2))
  physics.push(id, [-1, 0, 0])
  assert.ok(run(physics, 60).some(({ solid }) => solid === 'gate'))
})

/** The hits of the first step that has one. The ball flies at 10 m/s, so it meets both posts in the same step. */
function firstHits(physics: World): readonly Hit[] {
  physics.add(state([-30, 0, R], [0, 10, 0]))
  for (let i = 0; i < 20; i++) {
    physics.step()
    if (physics.hits.length > 0) return physics.hits
  }
  return []
}

test('a ball that meets two posts in one step gives both hits, also if they are one solid', () => {
  const [left, right] = [post(-30 - R - 3, 100), post(-30 + R + 3, 101)]
  const apart = firstHits(open([floor(), solid('left', left), solid('right', right)]))
  assert.deepEqual(apart.map(({ solid }) => solid).sort(), ['left', 'right'])
  const together = firstHits(open([floor(), solid('posts', [left, right])]))
  assert.deepEqual(together.map(({ solid }) => solid), ['posts', 'posts']) // prettier-ignore
})

/** What the game leads against the wall at the right side, and how it leads it by one step to the right, or back. Returns how far it came, in mm. */
const LED: Record<string, readonly [Partial<Solid>, (world: World, way: 1 | -1) => number]> = {
  'carried, waits': [{ motion: { is: 'carried', at: [0, 0, 0], letsGo: false } }, carryBy],
  carried: [{ motion: { is: 'carried', at: [0, 0, 0] } }, carryBy],
  slide: [{ motion: { is: 'slide', along: [1, 0, 0] } }, aimBy(1)],
  // With its middle far below, so that one step takes 1 mm.
  turn: [{ motion: { is: 'turn', at: [0, -100, 0] } }, aimBy(-(180 / Math.PI) * 0.01)],
}
function carryBy(world: World, way: 1 | -1): number {
  const [x] = world.where('it').at
  world.carry('it', { at: [x + way, 0], angle: 0 })
  world.step()
  return (world.where('it').at[0] - x) * way
}
function aimBy(size: number) {
  return (world: World, way: 1 | -1): number => {
    const from = world.moved('it')
    world.aim('it', from + way * size)
    world.step()
    return ((world.moved('it') - from) * way) / size
  }
}

test('after a squeeze, a solid that the game leads away from the ball goes at its full speed at once', () => {
  const stop = solid('stop', wall([[60, -200], [60, 200]])) // prettier-ignore
  const crate = pushed('crate', [30, 0], box(-8, -8, 8, 8))
  for (const [name, [motion, lead]] of Object.entries(LED))
    for (const isCrate of [false, true])
      for (const steps of [1, 3, 30]) {
        const about = `${name}, ${isCrate ? 'a crate' : 'a ball'}, ${steps} steps`
        const physics = open([stop, solid('it', wall([[0, -30], [0, 30]]), motion), ...(isCrate ? [crate] : [])]) // prettier-ignore
        if (!isCrate) physics.add(state([30, 0, 20]))
        for (let i = 0; !physics.blocked('it'); i++) {
          assert.ok(i < 60, `${about}: no squeeze`)
          lead(physics, 1)
        }
        for (let i = 1; i < steps; i++) lead(physics, 1)
        for (let i = 0; i < 6; i++) {
          const way = lead(physics, -1)
          assert.ok(way > 0.999, `${about}: ${way} of 1 mm in step ${i}`)
          assert.equal(physics.blocked('it'), false, about)
        }
      }
})
