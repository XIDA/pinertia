// A road or a wall that bends to a side is made of straight pieces, and a ball loses speed at each corner. The guide names these numbers.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import type { XY, XYZ } from '../src/index.ts'
import { ROOT } from './files.ts'
import { ballOf, open, R, solid } from './support.ts'

const RADIUS = 120
const SPEED = 1.5
const RADIANS = Math.PI / 180

/** Rolls a ball through a road that turns left by 90 degrees, with a point every `step` degrees. Returns the share of its speed that is left behind the bend. */
function kept(step: number): number {
  const bend = Array.from({ length: 90 / step + 1 }, (_, i): XY => [
    RADIUS * Math.cos(i * step * RADIANS),
    RADIUS * Math.sin(i * step * RADIANS),
  ])
  const path = [[RADIUS, -300] as const, ...bend, [-300, RADIUS] as const].map(([x, y]): XYZ => [x, y, 0])
  const physics = open([solid('road', { is: 'road', path, width: 50, side: 25 }, { bounce: 0.3 })], [0, 0, -9.81])
  physics.add({ at: [RADIUS, -100, R], velocity: [0, SPEED, 0], spin: [(-SPEED * 1000) / R / RADIANS, 0, 0] })
  for (let i = 0; i < 400 && ballOf(physics).x > -60; i++) physics.step()
  const { x, vx, vy } = ballOf(physics)
  assert.ok(x <= -60, 'it came through')
  return Math.hypot(vx, vy) / SPEED
}

test('a bend with a point every 15 degrees keeps nearly as much speed as a smooth one, and one with 45 degrees does not', () => {
  const [coarse, good, smooth] = [kept(45), kept(15), kept(1)]
  assert.ok(good > 0.9 * smooth, `${good} of ${smooth}`)
  assert.ok(coarse < 0.8 * smooth, `${coarse} of ${smooth}`)
  const words = [coarse, good, smooth].map((share) => share.toFixed(2))
  const row = `| 45 | ${words[0]} |\n| 15 | ${words[1]} |\n| 1 | ${words[2]} |`
  assert.ok(readFileSync(join(ROOT, 'docs/guide.md'), 'utf8').includes(row), `Fix: write in docs/guide.md:\n${row}`)
})
