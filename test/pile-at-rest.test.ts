// A pile of 40 balls that fell down a slope lies still after a few seconds, and then costs nearly nothing.
import assert from 'node:assert/strict'
import test from 'node:test'
import { scenes } from '../bench/scenes.ts'
import { createWorld } from '../src/index.ts'
import { RunningWorld } from '../src/world/running-world.ts'
import { dice } from './support.ts'

/** Chosen: the slowest of 30 such piles rests after 5 s, and the least calm one still has 0.04 events per step and 1 mm/s then. */
const [SECONDS, MOST_EVENTS, FASTEST] = [6, 0.3, 0.005]

for (const seed of [5, 15, 20])
  test(`a pile of 40 balls comes to rest, variant ${seed}`, () => {
    const world = scenes['40-pile']!.build(createWorld)
    assert.ok(world instanceof RunningWorld)
    const d = dice(seed)
    for (const { id } of world.balls) world.push(id, [d.between(-0.1, 0.1), d.between(-0.1, 0.1), 0])
    for (let step = 0; step < SECONDS * 240 - 120; step++) world.step()
    const before = world['solver'].events
    let fastest = 0
    for (let step = 0; step < 120; step++) {
      world.step()
      for (const { vx, vy, vz } of world.balls) fastest = Math.max(fastest, Math.hypot(vx, vy, vz))
    }
    const events = (world['solver'].events - before) / 120
    assert.ok(events <= MOST_EVENTS, `${events} events per step in the last half second`)
    assert.ok(fastest <= FASTEST, `the fastest ball still has ${fastest} m/s`)
  })
