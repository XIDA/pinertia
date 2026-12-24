// Under strong gravity or a strong force, a ball comes to rest and then hits nothing, and a real fall still counts.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, XYZ } from '../src/index.ts'
import { flipper, floor, open, post, R, solid, state, STEP, wall } from './support.ts'

const SECOND = Math.round(1 / STEP)
const DEGREES = Math.PI / 180
const lean = (g: number, slope: number): XYZ => [0, -g * Math.sin(slope * DEGREES), -g * Math.cos(slope * DEGREES)]

/** Where 1 or more balls start, and what they come to lie on. */
const SCENES: Readonly<Record<string, readonly [slope: number, solids: readonly Solid[], balls: readonly XYZ[]]>> = {
  floor: [0, [floor()], [[0, 0, R + 20]]],
  'a wall on a slope': [6.5, [floor(), solid('wall', wall([[-200, 0], [200, 0]], 5))], [[0, 5 + R + 30, R]]], // prettier-ignore
  'two posts': [6.5, [floor(), solid('left', post(-15, 0, 5)), solid('right', post(15, 0, 5))], [[0, 40, R]]],
  'a corner with two balls': [
    20,
    [floor(), solid('corner', wall([[-60, 60], [0, 0], [60, 60]], 4))], // prettier-ignore
    [[0, 60, R], [0, 60 + 2 * R + 5, R]], // prettier-ignore
  ],
}

for (const g of [24, 29.43, 60])
  for (const bounce of [0.2, 0.8])
    for (const [name, [slope, solids, balls]] of Object.entries(SCENES))
      test(`with ${g} m/s² and a bounce of ${bounce}, balls that lie on ${name} hit nothing`, () => {
        const lively = solids.map((one) => ({ ...one, bounce }))
        const physics = open(lively, lean(g, slope), balls.length)
        for (const at of balls) physics.add(state(at))
        let falls = 0
        for (let i = 0; i < 4 * SECOND; i++) {
          physics.step()
          falls += physics.hits.length
        }
        assert.ok(falls > 0, 'the fall before counts')
        let hits = 0
        for (let i = 0; i < SECOND; i++) {
          physics.step()
          hits += physics.hits.length + physics.ballHits.length
        }
        assert.equal(hits, 0)
      })

test('with 3 times the gravity, a ball that lies on a raised flipper hits it no more', () => {
  const physics = open([floor(), flipper('bat', 0, 0, 1), solid('stop', wall([[-20, -20], [-20, 120]], 5))], lean(29.43, 6.5)) // prettier-ignore
  physics.power('bat', true)
  for (let i = 0; i < SECOND; i++) physics.step()
  physics.add(state([20, 60, R]))
  for (let i = 0; i < 4 * SECOND; i++) physics.step()
  let hits = 0
  for (let i = 0; i < SECOND; i++) {
    physics.step()
    hits += physics.hits.length
  }
  assert.equal(hits, 0)
})

test('a ball that falls on a post under a strong force comes to rest', () => {
  for (const bounce of [0.35, 0.65, 0.8])
    for (const pull of [24, 60, 120, 250, 400])
      for (let height = 1; height <= 20; height++) {
        const physics = open([solid('post', post(0, 0, 25), { bounce })])
        physics.add(state([0, 25 + R + height * 2.7, 20]))
        physics.force = () => [0, -pull, 0]
        let hits = 0
        for (let i = 0; i < 3 * SECOND; i++) {
          physics.step()
          if (i >= 2 * SECOND) hits += physics.hits.length
        }
        assert.equal(hits, 0, `bounce ${bounce}, ${pull} m/s², from ${height * 2.7} mm`)
      }
})

test('a stopped gate starts again against a strong force', () => {
  for (const pull of [30, 120, 400]) {
    const gate = solid('gate', wall([[-60, 0], [60, 0]], 4, 0, 60), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
    const above = 19 + 2 * R
    const target = solid('target', wall([[-55, above], [55, above]], 4, 0, 60)) // prettier-ignore
    const physics = open([floor(-400, -300, 400, 900), gate, target], lean(9.81, 6.5))
    physics.add(state([0, 4 + R + 0.01, R]))
    physics.force = () => [0, -pull, 0]
    const go = (steps: number): number => {
      const from = physics.moved('gate')
      for (let i = 0; i < steps; i++) {
        physics.aim('gate', physics.moved('gate') + 0.1 * STEP * 1000)
        physics.step()
      }
      return (physics.moved('gate') - from) / (0.1 * STEP * 1000 * steps)
    }
    go(60)
    assert.ok(physics.blocked('gate'))
    physics.remove('target')
    const share = go(240)
    assert.ok(share > 0.95, `${pull} m/s²: it came ${share} of its way`)
  }
})
