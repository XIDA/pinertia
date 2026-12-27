// Check the side of a wall after a fast shot even when another ball hits a different wall in the same step.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'

const wall = (id: string, x: number) => ({
  id,
  shapes: [{ is: 'wall', path: [[x, 0], [x + 100, 0]], thick: 4 }] as const,
  bounce: 1,
  grip: 0,
})

test('a hit elsewhere cannot hide a crossing at a joint or at its exposed end', () => {
  const world = createWorld({ is2D: true })
  const right = wall('right', 0)
  world.put(wall('left', -100))
  world.put(right)
  world.put(wall('remote', 300))

  // In one step at 24 m/s the center travels 100 mm. With no second obstacle it cannot cross and return.
  const launch = (x: number) => world.add({ at: [x, 50], velocity: [0, -24], radius: 13.5 })
  const shot = (x: number, open = false) => {
    const target = launch(x)
    const remote = launch(350)
    world.step()
    const { y } = world.ball(target)!
    // The wall line is y = 0. A clear passage puts the whole ball beyond the far face.
    const clearance = 13.5 + 4 / 2
    assert.ok(open ? y < -clearance : y >= clearance, 'x=' + x + ', y=' + y + ', open=' + open)
    assert.ok(world.hits.some((hit) => hit.ball === remote && hit.solid === 'remote'))
    const events = world.crossings.filter((event) => event.ball === target && event.solid === 'right').map((event) => event.what)
    world.remove(target)
    world.remove(remote)
    return events
  }

  for (const x of [-0.0001, 0, 0.0001]) shot(x)
  world.switch('right', false)
  shot(40, true)
  shot(8)
  world.switch('right', true)
  shot(40)
  world.put({ id: right.id, shapes: right.shapes, sensor: true })
  assert.deepEqual(shot(40, true), ['enter', 'leave'])
  shot(8)
  world.put(right)
  assert.deepEqual(shot(40), [])
  shot(0)
})
