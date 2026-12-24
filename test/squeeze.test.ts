// A ball that a moving solid presses against a wall gives one hit of each, not one for each time that the solver bounces it.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Hit, World } from '../src/index.ts'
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
  physics.free()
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
