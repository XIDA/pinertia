// A step releases the last hit records even when the last participant was removed.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { RunningWorld } from '../src/world/running-world.ts'
import { pushed } from './pushed-shapes.ts'
import { floor, open, SLOPE, solid, STEP, wall } from './support.ts'

for (const reload of [false, true]) {
  test(`the final pushed pair leaves no events or retained records on removal${reload ? ' following a load' : ''}`, () => {
    const gate = solid('gate', wall([[-60, 0], [60, 0]]), { motion: { is: 'slide', along: [0, 1, 0] } })
    const it = pushed('it', [0, 40], [[-20, 0], [20, 0]], { r: 15, mass: 1, brake: 0.3 })
    const w = open([floor(), gate, solid('stop', wall([[-60, 80], [60, 80]])), it], SLOPE) as RunningWorld
    for (let i = 0; i < 60 && !w.pushedHits.length; i++) {
      w.aim('gate', w.moved('gate') + 0.1 * STEP * 1000)
      w.step()
    }
    const pairs = () => w['pushed']['pairs'].length
    assert.ok(w.pushedHits.length && pairs())
    if (reload) w.load(w.save())
    w.remove('it')
    w.step()
    assert.equal(w.pushedHits.length, 0)
    assert.equal(w.events.length, 0)
    assert.equal(pairs(), 0)
  })

  test(`the last ball collision leaves no events or retained records on removal${reload ? ' following a load' : ''}`, () => {
    const w = open([], [0, 0, 0], 2) as RunningWorld
    w.add({ at: [0, 0, 0], radius: 5 })
    const id = w.add({ at: [15, 0, 0], velocity: [-2, 0, 0], radius: 5 })
    const found = () => w['metBalls']['found'].size
    w.step()
    assert.ok(w.ballHits.length && found())
    if (reload) w.load(w.save())
    w.remove(id)
    w.step()
    assert.equal(w.ballHits.length, 0)
    assert.equal(w.events.length, 0)
    assert.equal(found(), 0)
  })
}
