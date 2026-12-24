// A pushed solid slides along a side that is made of several pieces: the seams between them do not stop it.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, XY, XYZ } from '../src/index.ts'
import { box, LEVEL, pushed, randomOutline, round } from './pushed-shapes.ts'
import { dice, floor, near, open, solid, wall } from './support.ts'

/** At each of the 5 seams on its way, a ball loses about 1 millionth of its speed, too: the round end of a piece is met a hair beside its side. */
const MOST_LOST = 2e-5
/** It comes to the side with 0.1 m/s. If it lands just on a seam, the push leans by less than 1 thousandth, and so much of this speed goes along the side. */
const LANDING = 0.1
const MOST_GAINED = LANDING * 1e-3

/** Many points on one straight side, so that several triangles share it. */
const side = (y: number): XY[] => Array.from({ length: 9 }, (_, i): XY => [i * 87 - 350, y])
const steps: Record<string, Solid> = {
  'a raised floor': solid('step', { is: 'floor', z: 20, outline: [...side(0), [346, 200], [-350, 200]] }),
  'the side of a ramp': solid('step', {
    is: 'road',
    path: side(100).map(([x, y], i): XYZ => [x, y, 20 + i]),
    width: 200,
    side: 0,
  }),
  'pieces of a wall': solid('step', wall(side(5), 5)),
}

for (const [name, step] of Object.entries(steps))
  test(`the seams of ${name} do not stop a pushed solid`, () => {
    const d = dice(41)
    const outlines = [{ corners: box(-20, -20, 20, 20), r: 5 }, { corners: round(6, 25), r: 3 }, { corners: [[0, 0]] as XY[], r: 20 }, ...Array.from({ length: 12 }, () => randomOutline(d))] // prettier-ignore
    for (const [i, { corners, r }] of outlines.entries()) {
      const top = Math.max(...corners.map(([, y]) => y)) + r
      const physics = open([floor(), { ...step, grip: 0, bounce: 0.5 }, pushed('it', [-250, -top - 3], corners, { r })], LEVEL)
      physics.push('it', [1, LANDING, 0])
      let [slowest, fastest] = [Infinity, 0]
      for (let k = 0; k < 120; k++) {
        physics.pull('it', [0, 3, 0])
        physics.step()
        const speed = physics.where('it').velocity[0]
        slowest = Math.min(slowest, speed)
        fastest = Math.max(fastest, speed)
      }
      assert.ok(slowest > 1 - MOST_LOST, `outline ${i} slowed down to ${slowest} m/s`)
      assert.ok(fastest < 1 + MOST_GAINED, `outline ${i} sped up to ${fastest} m/s`)
      assert.ok(near(physics.where('it').at[1], -top, 0.02), `outline ${i} stands at ${physics.where('it').at[1] + top} mm`)
    }
  })
