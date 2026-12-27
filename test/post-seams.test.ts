// Coincident ends in one solid must leave a surface for the ball to hit.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type XY } from '../src/index.ts'

const post: XY[] = [[0, 0]]
const left: XY[] = [[-60, 0], [0, 0]]
const down: XY[] = [[0, 0], [0, -60]]

function* orders(paths: XY[][]): Generator<XY[][]> {
  if (!paths.length) yield []
  for (const [i, path] of paths.entries()) {
    if (paths.indexOf(path) === i) for (const rest of orders(paths.filter((_, j) => i !== j))) yield [path, ...rest]
  }
}

for (const paths of [[post], [post, post], [post, post, post], [post, left], [post, left, down]]) {
  const name = paths.map((p) => p === post ? 'post' : p === left ? 'left' : 'down').join(' + ')
  const solid = { id: 'one', bounce: 1, grip: 0 }
  const wall = (path: XY[]) => ({ is: 'wall', path, thick: 10 } as const)
  test('one solid stops a shot from above at ' + name, () => {
    for (const order of orders(paths)) {
      const w = createWorld({ gravity: [0, 0, 0] })
      w.put({ ...solid, shapes: order.map((path) => ({ ...wall(path), bottom: 0, top: 40 })) })
      const id = w.add({ at: [2, 0, 70], radius: 13.5, velocity: [0, 0, -24] })
      w.step()
      const { z, vz } = w.ball(id)!
      assert.deepEqual([z, vz, w.hits.length], [137, 24, 1])
      w.step()
      assert.equal(w.ball(id)!.z, 237)
    }
  })
  test('one solid stops a 2D shot at ' + name, () => {
    for (const order of orders(paths)) {
      const w = createWorld({ is2D: true, gravity: [0, 0] })
      w.put({ ...solid, shapes: order.map(wall) })
      const id = w.add({ at: [50, 0], radius: 13.5, velocity: [-24, 0] })
      w.step()
      const { x, vx } = w.ball(id)!
      assert.ok(Math.abs(x - 87) < 1e-8)
      assert.deepEqual([vx, w.hits.length], [24, 1])
    }
  })
}
