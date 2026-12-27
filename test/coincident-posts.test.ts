// A post has no straight side that can hide another post or the end of a wall.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type XY } from '../src/index.ts'

test('coincident posts and overlapping wall ends keep a real surface in either order', () => {
  const post: XY[] = [[0, 0]]
  const wall: XY[] = [[-100, 0], [0, 0]]
  for (const paths of [[post, post], [post, post, post], [wall, wall], [wall, post], [post, wall]]) {
    for (const off of [-1, 0, 1]) {
      const w = createWorld({ is2D: true })
      paths.forEach((path, i) => w.put({ id: String(i), shapes: [{ is: 'wall', path, thick: 10 }], bounce: 1, grip: 0 }))
      if (off >= 0) w.switch(String(off), false)
      const id = w.add({ at: [4, 50], velocity: [0, -24], radius: 13.5 })
      const saved = w.save()
      const shoot = () => {
        w.step()
        const ball = w.ball(id)!
        assert.ok(ball.y > 79 && ball.vy > 21)
        assert.ok(w.hits.length > 0 && w.hits.every(hit => hit.solid !== String(off)))
        return [ball, w.hits] as const
      }
      const first = shoot()
      w.load(saved)
      assert.deepEqual(shoot(), first)
    }
  }
})
