// A corner of a many-sided block must not be mistaken for an end of a turning bar.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type XY } from '../src/index.ts'
import { open, solid, wall } from './support.ts'
import { pushed, round } from './pushed-shapes.ts'

test('a turning bar hits the same place on mirrored blocks with 160 corners', () => {
  // The solver orders corners from the left. Mirroring in y puts the top contact above index 100.
  function strike(side: number) {
    const bar = solid('arm', wall([[-70, 0], [70, 0]]), { motion: { is: 'turn', at: [-70, 0, 0] } })
    const w = open([bar, pushed('block', [0, side * 31], round(160, 20, -Math.PI / 2))])
    w.aim('arm', side * 2)
    w.step()
    const hit = w.pushedHits.find((h) => h.solid === 'block')
    assert.ok(hit)
    const [vx, vy] = w.where('block').velocity
    return [hit.place[0], side * hit.place[1], hit.speed, vx, side * vy]
  }
  const up = strike(1)
  const down = strike(-1)
  up.forEach((value, i) => assert.ok(Math.abs(value - down[i]!) < 1e-9, value + ' versus ' + down[i]))
})

test('a contact of format 4 or 5 cannot be read in behavior 11', () => {
  const w = open([pushed('block', [0, 0], round(160, 20))])
  const saved = w.save()
  assert.equal(saved.behavior, 11)
  assert.equal(saved.format, 6)
  w.push('block', [1, 0, 0])
  w.step()
  const before = w.save()
  for (const format of [4, 5]) {
    const old = { ...saved, format }
    const error = { code: 'wrong-save', message: new RegExp(`its format is ${format}, and this is format 6`) }
    assert.throws(() => w.load(old), error)
    assert.deepEqual(w.save(), before)
    // Checking the header must not even read the payload.
    assert.throws(() => w.load({ ...old, get data(): never { throw new Error('read the old payload') } }), error)
    assert.deepEqual(w.save(), before)
  }
})

test('a wall with 150,000 points can turn, be saved, and go away', () => {
  const world = createWorld({ gravity: [0, 0, -9.81] })
  const path = Array.from({ length: 150_000 }, (_, i): XY => [i / 2, 100 * Math.sin(i / 300)])
  world.put({
    id: 'long',
    shapes: [{ is: 'wall', path, thick: 4, top: 30 }],
    bounce: 0.3,
    grip: 0.3,
    motion: { is: 'turn', at: [0, 0, 0] },
  })
  world.step()
  world.load(world.save())
  world.remove('long')
  assert.equal(world.solids.length, 0)
})

test('a moving wall with 150,000 points can squeeze a ball', () => {
  const world = createWorld({ gravity: [0, 0, -9.81] })
  const more = { bounce: 0.3, grip: 0.3 }
  const path = Array.from({ length: 150_000 }, (_, i): XY => [i / 2 - 50, 0])
  world.put({ id: 'floor', shapes: [{ is: 'floor', outline: [[-99, -99], [99, -99], [99, 99], [-99, 99]], z: 0 }], ...more }) // prettier-ignore
  world.put({ id: 'post', shapes: [{ is: 'wall', path: [[0, 60]], thick: 20, top: 40 }], ...more })
  world.put({ id: 'long', shapes: [{ is: 'wall', path, thick: 4, top: 30 }], ...more, motion: { is: 'slide', along: [0, 1, 0] } })
  world.add({ at: [0, 30, 13.5] })
  let blocked = 0
  for (let step = 0; step < 60; step++) {
    world.aim('long', world.moved('long') + 0.5)
    world.step()
    if (world.blocked('long')) blocked++
  }
  assert.ok(blocked > 5, `it is blocked in only ${blocked} steps`)
})

test('a ball gets into a sensor with 150,000 points', () => {
  const world = createWorld({ is2D: true })
  const path = Array.from({ length: 150_000 }, (_, i): XY => [i, 0])
  world.put({ id: 'lane', shapes: [{ is: 'wall', path, thick: 4 }], sensor: true })
  world.add({ at: [50, 20], velocity: [0, -1] })
  let entered = 0
  for (let step = 0; step < 20; step++) {
    world.step()
    entered += world.crossings.length
  }
  assert.equal(entered, 2)
})
