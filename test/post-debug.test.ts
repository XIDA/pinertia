// A centered post needs a visible outline even though its two ends coincide.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type XY } from '../src/index.ts'
import { debugLines } from '../src/debug.ts'

for (const dimensions of [2, 3]) {
  for (const span of [0, 30]) {
    test(`${dimensions}D debug lines trace the full ${span ? 'wall' : 'post'}`, () => {
      const path: XY[] = [[7, -9]]
      if (span) path.push([7 + span, -9])
      const wall = { is: 'wall', path, thick: 10 } as const
      const solid = { id: 'rail', bounce: 1, grip: 0 }
      function outline() {
        if (dimensions === 2) {
          const world = createWorld({ is2D: true })
          world.put({ ...solid, shapes: [wall] })
          return debugLines(world, ['still'])[0]!.points
        }
        const world = createWorld()
        world.put({ ...solid, shapes: [{ ...wall, bottom: 0, top: 20 }] })
        return debugLines(world, ['still'])[0]!.points
      }
      const points = outline()
      assert.ok(points.length >= 16 * 2 * dimensions)
      assert.equal(points.length % (2 * dimensions), 0)
      assert.ok(points.every(Number.isFinite))
      const bounds = [[2, 12 + span], [-14, -4], [0, 20]] as const
      for (const [axis, [low, high]] of bounds.slice(0, dimensions).entries()) {
        const values = points.filter((_, i) => i % dimensions === axis)
        assert.ok(Math.abs(Math.min(...values) - low) < 0.002)
        assert.ok(Math.abs(Math.max(...values) - high) < 0.002)
      }
    })
  }
}
