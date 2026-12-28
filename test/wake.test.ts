// A game that shakes the table says so with `wake`. Else, the engine takes a small shaking for a ball that swings in one place, and takes its speed.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'
import { floor, open, state } from './support.ts'

const STEP = 1 / 240

/** Pushes the table out and back so many times, by 2.4 mm: `push` steps faster, `coast` steps on, slower, and the same way back. Gives the place and the speed of a ball that rolls. */
function shake(push: number, coast: number, times: number, wakes: boolean): readonly [x: number, vx: number] {
  const world = open([floor()], [0, 0, -9.81])
  const id = world.add(state([0, 0, 13.5]))
  const pull = 2.4e-3 / (push * (push + coast) * STEP * STEP)
  const once = [push, coast, 2 * push, coast, push].flatMap((steps, i) => Array<number>(steps).fill([1, 0, -1, 0, 1][i]! * pull))
  for (let time = 0; time < times; time++)
    for (const now of once) {
      world.force = () => [now, 0, 0]
      if (wakes) world.wake()
      world.step()
    }
  const { x, vx } = world.ball(id)!
  return [x, vx]
}

test('a ball is back in its place after the table was shaken, if the game wakes it', () => {
  for (const [push, coast] of [
    [4, 10],
    [6, 20],
    [8, 30],
    [12, 12],
  ] as const) {
    // prettier-ignore
    const [x, vx] = shake(push, coast, 14, true)
    assert.ok(Math.abs(x) < 0.01 && Math.abs(vx) < 1e-4, `${push} and ${coast} steps: at ${x} mm with ${vx} m/s`)
  }
  assert.ok(
    Math.abs(shake(6, 20, 14, false)[0]) > 10,
    'without `wake`, the ball stays in its place, too, so this test shows nothing',
  )
})

test('a ball that nobody wakes any more loses its swing as always', () => {
  const swing = (woken: number): number => {
    const world = createWorld({ gravity: [0, -9.81], is2D: true })
    world.put({ id: 'bowl', shapes: [{ is: 'wall', path: [[-100, 5], [0, 0], [100, 5]], thick: 4 }], bounce: 0, grip: 0 }) // prettier-ignore
    const id = world.add({ at: [0.9, 15.6] })
    for (let step = 0; step < 1200; step++) {
      if (step < woken) world.wake()
      world.step()
    }
    let most = 0
    for (let step = 0; step < 240; step++, world.step()) most = Math.max(most, Math.abs(world.ball(id)!.vx))
    return most
  }
  assert.ok(swing(0) < 0.01)
  assert.ok(swing(240) < 0.01)
  assert.ok(swing(1e9) > 0.02)
})
