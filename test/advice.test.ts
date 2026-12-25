// The numbers that the guide gives with its advice: how long a flipper swings, what a door does that gets a new place too rarely, and how fast `decide` can make a ball.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Answer, Hit, Solid } from '../src/index.ts'
import { dice, open, STEP } from './support.ts'

const NOTHING = [0, 0, 0] as const
const wall = (id: string, y: number, more: Partial<Solid>): Solid => ({
  id,
  shapes: [{ is: 'wall', path: [[-500, y], [500, y]], thick: 10, top: 60 }],
  bounce: 0.5,
  grip: 0.2,
  ...more,
}) // prettier-ignore

test('tipSpeed is 2 x reach x angle / time, up and down, with the round end in the reach', () => {
  const d = dice(1)
  for (let i = 0; i < 100; i++) {
    const [length, thickEnd, angle] = [d.between(30, 120), d.between(4, 20), d.between(20, 120)]
    const tipSpeed = { up: d.between(2, 11), down: d.between(1, 8) }
    const world = open([
      {
        id: 'flipper',
        shapes: [{ is: 'wall', path: [[0, 0], [length, 0]], thick: 20, thickEnd, top: 20 }], // prettier-ignore
        motion: { is: 'hinge', at: [0, 0, 0], stops: [0, angle], tipSpeed },
        bounce: 0.5,
        grip: 0.2,
      },
    ], NOTHING) // prettier-ignore
    for (const [on, speed] of [
      [true, tipSpeed.up],
      [false, tipSpeed.down],
    ] as const) {
      // prettier-ignore
      const seconds = (2 * ((length + thickEnd / 2) / 1000) * ((angle * Math.PI) / 180)) / speed
      world.power('flipper', on)
      const steps = Math.floor(seconds / STEP - 1e-6)
      for (let step = 0; step < steps; step++) world.step()
      // Evenly faster: after a share of the time, it has gone the square of this share.
      const gone = on ? world.moved('flipper') : angle - world.moved('flipper')
      assert.ok(Math.abs(gone / angle - ((steps * STEP) / seconds) ** 2) < 1e-6, `${i}: ${gone} of ${angle} degrees`)
      world.step()
      assert.ok(Math.abs(world.moved('flipper') - (on ? angle : 0)) < 1e-9, `${i}: ${world.moved('flipper')} and not at the stop`)
    }
  }
})

test('a door that gets a new place in each fourth step throws a ball four times as fast', () => {
  const fastest = (every: number): number => {
    const world = open([wall('door', 0, { motion: { is: 'slide', along: [0, 1, 0] } })], NOTHING)
    world.add({ at: [0, 18.5, 30] })
    let most = 0
    for (let step = 1; step <= 60; step++) {
      if (step % every === 0) world.aim('door', 500 * STEP * step)
      world.step()
      most = Math.max(most, world.balls[0]!.vy)
    }
    return most
  }
  assert.ok(Math.abs(fastest(1) - 0.75) < 0.01, `${fastest(1)} m/s`)
  assert.ok(Math.abs(fastest(4) - 3) < 0.01, `${fastest(4)} m/s`)
})

test('between two close walls, `decide` makes a ball far faster in one step, and a limit in its answer holds', () => {
  const fastest = (decide: (hit: Hit) => Answer): number => {
    const world = open([wall('low', -19.5, { decide }), wall('high', 19.5, { decide })], NOTHING)
    world.add({ at: [0, 0, 30], velocity: [0, 1, 0] })
    let most = 0
    for (let step = 0; step < 60; step++) {
      world.step()
      most = Math.max(most, Math.abs(world.balls[0]!.vy))
    }
    return most
  }
  assert.ok(fastest(({ speed }) => speed + 3) > 300)
  assert.equal(
    fastest(({ speed }) => Math.min(speed + 3, 10)),
    10,
  )
})
