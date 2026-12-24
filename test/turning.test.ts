// A round wall or rim that turns around its own middle has the same shape at every moment. Without grip the ball cannot feel it turn.
// The way of the ball along the curve is not the speed of the touched place: that would be wrong and make floods of tiny contacts.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape, XYZ } from '../src/index.ts'
import { ballOf, dice, floor, open, R, solid, state } from './support.ts'

const SHOTS = process.env['LONG'] ? 2000 : 150
const STEPS = 24
const THICK = 3

/** Shoots a ball around inside of the ring. Returns its speed after each step. */
function speeds(radius: number, turn: number, start: XYZ, velocity: XYZ, bounce: number): number[] {
  const ring: Shape = { is: 'arc', at: [0, 0], radius, start: 0, sweep: 360, thick: 2 * THICK, bottom: -40, top: 40 }
  const motion = { is: 'turn', at: [0, 0, 0], axis: [0, 0, 1] } as const
  const physics = open([solid('ring', ring, { bounce, grip: 0, motion })])
  physics.add(state(start, velocity))
  const list: number[] = []
  for (let k = 1; k <= STEPS; k++) {
    physics.aim('ring', k * turn)
    physics.step()
    const { vx, vy, vz } = physics.balls[0]!
    list.push(Math.hypot(vx, vy, vz))
  }
  physics.free()
  return list
}

test('a ball inside of a ring without grip does not feel that the ring turns', () => {
  const d = dice(11)
  for (let shot = 0; shot < SHOTS; shot++) {
    const radius = d.between(30, 80)
    const place = d.between(0, radius - THICK - R - 1)
    const [angle, way] = [d.between(0, 2 * Math.PI), d.between(0, 2 * Math.PI)]
    const speed = d.between(0.5, 4.5)
    const start: XYZ = [place * Math.cos(angle), place * Math.sin(angle), 0]
    const velocity: XYZ = [speed * Math.cos(way), speed * Math.sin(way), 0]
    const bounce = d.pick([0, 0.4, 0.8])
    const still = speeds(radius, 0, start, velocity, bounce)
    const turning = speeds(radius, d.between(-20, 20), start, velocity, bounce)
    // The same hit may come just before the end of a step in one table and just after it in the other. So one of the last steps must fit.
    const off = Math.min(...still.map((v, k) => Math.abs(v - turning[k]!)).slice(-4))
    assert.ok(off < 0.01, `shot ${shot}: ${off.toFixed(3)} m/s off`)
  }
})

test('a gate that shoves a ball along a wall does not sink into it', () => {
  // At the end of each step, the ball was pushed out of the wall and into the gate, once 0.043 mm in all.
  const smooth = { bounce: 0.2, grip: 0 }
  const reach = Math.hypot(113, 65)
  const start = Math.atan2(65, -113)
  const bar: Shape = { is: 'wall', path: [[-60, -65], [-173, 0]], thick: 4, bottom: 0, top: 50 } // prettier-ignore
  const physics = open(
    [
      { ...floor(), ...smooth },
      solid('wall', { is: 'wall', path: [[-32, -62], [32, 62]], thick: 4, bottom: 0, top: 50 }, smooth), // prettier-ignore
      solid('gate', bar, { ...smooth, motion: { is: 'turn', at: [-60, -65, 0] } }),
    ],
    [0, 0, -9.8],
  )
  physics.add(state([-33, -10, R + 0.01]))
  for (let step = 0; step < 440; step++) {
    physics.aim('gate', physics.moved('gate') - 0.22)
    physics.step()
    const { x, y } = ballOf(physics)
    const angle = start + (physics.moved('gate') * Math.PI) / 180
    const [dx, dy] = [x + 60, y + 65]
    const along = dx * Math.cos(angle) + dy * Math.sin(angle)
    const deep = R + 2 - Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle))
    if (along > 0 && along < reach) assert.ok(deep < 0.0101, `step ${step}: ${deep.toFixed(4)} mm deep`)
  }
  physics.free()
})
