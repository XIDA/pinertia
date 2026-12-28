// A corner of a many-sided block must not be mistaken for an end of a turning bar.
import assert from 'node:assert/strict'
import test from 'node:test'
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
