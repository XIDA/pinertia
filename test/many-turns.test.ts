// An angle may have many turns more than it needs. It means the same until it has too few digits left, and from there on it is refused.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { slope, type Shape, type Solid, type World } from '../src/index.ts'
import { open } from './support.ts'

/** In mm: a wall of 1 m, whose far end must be at its place to 0.001 mm. */
const LONG = 1000
const bar: Shape = { is: 'wall', path: [[0, 0], [LONG, 0]], thick: 10, top: 50 } // prettier-ignore
const arc = (start: number): Shape => ({ is: 'arc', at: [0, 0], radius: LONG, start, sweep: 60, thick: 10, top: 50 })
const make = (shape: Shape, motion?: Solid['motion']): World =>
  open([{ id: 'it', shapes: [shape], bounce: 0.5, grip: 0.2, ...(motion && { motion }) }])

/** Each one ends in the direction of this angle. */
const ways: Readonly<Record<string, (angle: number) => World>> = {
  'the start of an arc': (angle) => make(arc(angle - 60)),
  'the place of a carried solid': (angle) => {
    const world = make(bar, { is: 'carried', at: [0, 0, 0] })
    world.switch('it', false)
    world.jump('it', { at: [0, 0], angle })
    world.switch('it', true)
    return world
  },
  'the stops of a hinge': (angle) => make(bar, { is: 'hinge', at: [0, 0, 0], stops: [angle, angle + 30], tipSpeed: { up: 1 } }),
}

/** How far a point is from it that lies 20 degrees behind its end. */
const room = (world: World): number =>
  world.room([LONG * Math.cos((100 * Math.PI) / 180), LONG * Math.sin((100 * Math.PI) / 180), 20], 1)

for (const [name, build] of Object.entries(ways))
  test(`${name} may have 150 million turns too many, and not more`, () => {
    const exact = room(build(80))
    assert.ok(exact > 300, `${exact} mm`)
    for (const turns of [1, -7, 1000, 1e6, -1e8, 1.5e8]) {
      const off = Math.abs(room(build(80 + 360 * turns)) - exact)
      assert.ok(off < 0.001, `${turns} turns: ${off} mm away`)
    }
    for (const turns of [1e9, -1e9, 1e15, 1e60])
      assert.throws(() => build(80 + 360 * turns), { code: 'bad-input' }, `${turns} turns`)
  })

test('the slope of a table, too', () => {
  for (const turns of [1, -7, 1000]) assert.ok(Math.abs(slope(6 + 360 * turns)[1] - slope(6)[1]) < 1e-9)
  for (const degrees of [1e18, -1e18, 1e300, Infinity, NaN]) assert.throws(() => slope(degrees), { code: 'bad-input' })
})
