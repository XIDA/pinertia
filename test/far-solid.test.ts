// A solid far away moves the cells of the grid. That changes no bit of a game, also when a ball touches two walls at the same moment.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ballOf, open, post, run, solid, state, wall } from './support.ts'

/** The ball flies into the corner of two walls, one with grip and one nearly without, so their order counts. */
function shot(far?: number): unknown {
  const side = solid('side', wall([[-18.5, 0], [-18.5, 200]]), { bounce: 0.2, grip: 0.1 }) // prettier-ignore
  const under = solid('under', wall([[0, -18.5], [300, -18.5]]), { bounce: 0.8, grip: 0.9 }) // prettier-ignore
  const world = open([side, under, ...(far === undefined ? [] : [solid('far', post(-far, -far))])])
  world.add(state([32, 32, 20], [-1, -1, 0]))
  run(world, 40)
  return ballOf(world)
}

test('a solid far away does not change which of two walls a ball touches first', () => {
  const alone = shot()
  // The cells are 30 mm wide, so these are all places of the walls in them.
  for (let far = 1000; far < 1030; far++) assert.deepEqual(shot(far), alone, `with a post at ${far} mm`)
})
