// No set of short walls may hide all the surfaces that would stop a ball alone.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type XY } from '../src/index.ts'

function shot(paths: XY[][]) {
  const w = createWorld({ gravity: [0, 0, 0] })
  paths.forEach((path, i) => w.put({ id: String(i), bounce: 1, grip: 0, shapes: [{ is: 'wall', path, thick: 10, bottom: 0, top: 40 }] }))
  const id = w.add({ at: [0, 2, 70], radius: 13.5, velocity: [0, 0, -24] })
  w.step()
  const { z, vz } = w.ball(id)!
  return [z, vz, w.hits.length]
}

test('two short walls with overlapping ends still stop a shot from above', () => {
  const a: XY[] = [[0.00025, 0], [-0.00075, -0.0001]]
  const b: XY[] = [[-0.00025, 0], [0.00075, -0.0001]]
  for (const paths of [[a], [b], [a, b], [b, a]]) assert.deepEqual(shot(paths), [137, 24, 1])
})

function* orders(paths: XY[][]): Generator<XY[][]> {
  if (!paths.length) yield []
  for (const [i, path] of paths.entries()) {
    for (const rest of orders(paths.filter((_, j) => i !== j))) yield [path, ...rest]
  }
}

test('every order of a ring of short walls keeps a top face', () => {
  for (const n of [2, 3, 4, 5]) {
    const gap = [0, 0.00005, 0.0005, 0.01][n - 2]!
    const vertices = Array.from({ length: n }, (_, i): XY => {
      const angle = (2 * Math.PI * i) / n
      return [0.02 * Math.cos(angle), 0.02 * Math.sin(angle)]
    })
    const paths = vertices.map((start, i): XY[] => {
      const [x, y] = vertices[(i + 1) % n]!
      return [start, [x + gap, y]]
    })
    for (const path of paths) assert.deepEqual(shot([path]), [137, 24, 1])
    for (const order of orders(paths)) assert.deepEqual(shot(order), [137, 24, 1], JSON.stringify(order))
  }
})
