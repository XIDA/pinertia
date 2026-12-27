// A mirrored sloping bend must give the same clearance to a ball above its surface.
import assert from 'node:assert/strict'
import test from 'node:test'
import { roadEdges, trianglesOf, type PathRoad } from '../src/world/geometry.ts'
import { createWorld, type XYZ } from '../src/index.ts'

test('mirrored roads agree through even and uneven bends', () => {
  function clearance(sign: number, last: number) {
    const w = createWorld()
    const path: XYZ[] = [[0, 0, 0], [0, 100, 10], [sign * 30, 200, 30], [sign * last, 300, 40]]
    w.put({ id: 'road', shapes: [{ is: 'road', path, width: 45, side: 0 }], bounce: 0.5, grip: 0.2 })
    return w.room([sign * 15, 150, 50], 5)
  }
  for (const last of [90, 60, 65]) assert.ok(Math.abs(clearance(1, last) - clearance(-1, last)) < 1e-9)
})

test('a single round post has the same reach from both sides', () => {
  for (const side of [-1, 1]) {
    const w = createWorld({ is2D: true })
    w.put({ id: 'post', shapes: [{ is: 'wall', path: [[0, 0]], thick: 10 }], bounce: 1, grip: 0 })
    w.add({ at: [side * 25, 0], radius: 5, velocity: [-side * 6, 0] })
    w.step()
    // The center must travel 15 mm before contact at a radius of 5 + 5 mm.
    assert.ok(Math.abs(w.hits[0]!.after - 0.015 / 6) < 1e-9)
  }
})

test('a bend breaks a diagonal tie within 0.0001 mm even when the other diagonal is shorter', () => {
  const road: PathRoad = {
    is: 'road', width: 45, side: 0,
    path: [[-30, 0, 0], [0, 100, 10], [0, 200, 30], [-29.9999, 300, 40]],
  }
  const edges = roadEdges(road)
  const [a, b] = edges[1]!
  const [c, d] = edges[2]!
  const length = (p: XYZ, q: XYZ) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
  const gap = length(b, c) - length(a, d)
  assert.ok(gap > 1e-7 && gap < 1e-4, String(gap))
  // The path turns left. The two faces must share the diagonal from right to left.
  const faces = trianglesOf(road).slice(2, 4)
  assert.equal(faces.length, 2)
  for (const face of faces) {
    assert.ok(face.some(point => point[0] === b[0] && point[1] === b[1]))
    assert.ok(face.some(point => point[0] === c[0] && point[1] === c[1]))
  }
})
