// A game may step another world at any time, also in its answer to a hit. That changes nothing in this one.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld } from '../src/index.ts'

function scene(x: number) {
  const w = createWorld({ is2D: true })
  const calls: string[] = []
  const rail = (id: string, start: number) => ({
    id, shapes: [{ is: 'wall', path: [[start, 0], [start + 100, 0]], thick: 4 }] as const, bounce: 1, grip: 0,
  })
  for (const part of [rail('left', -100), rail('right', 0)]) {
    w.put({ ...part, decide() { calls.push(part.id); return 'pass' as const } })
  }
  const ball = w.add({ at: [x, 20], velocity: [0, -2], radius: 13.5 })
  const other = createWorld({ is2D: true })
  other.put(rail('remote', 0))
  other.add({ at: [40, 50], velocity: [0, -24], radius: 13.5 })
  w.step()
  const interrupt = () => {
    other.step()
    assert.equal(other.hits[0]?.solid, 'remote')
  }
  return { w, ball, calls, interrupt }
}

test('a passing ball asks once per rail across two steps even with another world between', () => {
  for (const between of [false, true]) {
    const { w, calls, interrupt } = scene(0.001)
    if (between) interrupt()
    w.step()
    assert.deepEqual(calls, ['right', 'left'])
  }
})

test('ahead sees the exposed end beside a rail that lets this ball pass', () => {
  const { w, ball, interrupt } = scene(40)
  const query = () => w.ahead([8, 50], [0, -100], 13.5, ball)
  const before = query()
  assert.equal(before?.solid, 'left')
  interrupt()
  assert.deepEqual(query(), before)
})

test('a step of another world in the answer to a hit does not change which balls of a pile bounce', () => {
  const cup = (bounce: number, balls: number[][], decide?: () => 'bounce') => {
    const world = createWorld({ gravity: [0, -9.81] })
    const path = [[0, 400], [0, 20], [100, 0], [100, 400]] as const // prettier-ignore
    world.put({ id: 'cup', shapes: [{ is: 'wall', path, thick: 10 }], bounce, grip: 0.3, ...(decide && { decide }) })
    for (const [x, y, vx, vy] of balls) world.add({ at: [x!, y!], velocity: [vx!, vy!] })
    return world
  }
  const play = (isBeside: boolean): string[] => {
    const beside = cup(0.6, [[33, 40, -1, -4], [22, 70, 0, -3], [24, 100, -2, -1], [40, 130, 0, -3]]) // prettier-ignore
    const world = cup(0.3, [[37, 40, 2, 0], [71, 70, 1, -2]], () => {
      if (isBeside) beside.step()
      return 'bounce'
    }) // prettier-ignore
    return Array.from({ length: 100 }, () => {
      world.step()
      return JSON.stringify(world.balls)
    })
  }
  assert.deepEqual(play(true), play(false))
})
