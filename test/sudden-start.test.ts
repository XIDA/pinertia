// A solid that the game starts at once hits the ball that lies on it, exactly as it hits one that nobody can tell from it, 0.01 mm away.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { slope, type Motion, type Solid, type World, type XYZ } from '../src/index.ts'
import { floor, near, open, R, solid, STEP, wall } from './support.ts'

const THICK = 5
const SLIDE: Motion = { is: 'slide', along: [0, 1, 0] }
const level = (along: Motion, bounce: number, x0 = -60, x1 = 60): Solid =>
  solid('plunger', wall([[x0, 0], [x1, 0]], THICK), { motion: along, bounce, grip: 0 }) // prettier-ignore
/** Balls above each other in a lane, with this gap below each. */
const row = (count: number, gap: number): XYZ[] =>
  Array.from({ length: count }, (_, i) => [0, THICK + R + gap + i * (2 * R + gap), R])

interface Start {
  readonly solids: (bounce: number, gap: number) => Solid[]
  readonly balls: (gap: number) => XYZ[]
  readonly go: (physics: World, speed: number) => void
}
const aim = (physics: World, speed: number): void => physics.aim('plunger', physics.moved('plunger') + speed * 1000 * STEP)
const crate = (gap: number): Solid =>
  solid('crate', { is: 'block', corners: [[-14, 6 + gap], [14, 6 + gap], [14, 34 + gap], [-14, 34 + gap]], round: 1, top: 40 }, { motion: { is: 'pushed', at: [0, 20 + gap, 0], weight: 1, brake: 0.3, within: [[-200, -100], [200, -100], [200, 900], [-200, 900]] }, bounce: 0.8 }) // prettier-ignore

const STARTS: Record<string, Start> = {
  'a slide': { solids: (bounce) => [level(SLIDE, bounce)], balls: (gap) => row(1, gap), go: aim },
  'a slide under two balls': { solids: (bounce) => [level(SLIDE, bounce)], balls: (gap) => row(2, gap), go: aim },
  'a slide beside a wall': {
    solids: (bounce) => [level(SLIDE, bounce, -10, 60), solid('side', wall([[-THICK - R, -40], [-THICK - R, 900]], THICK))], // prettier-ignore
    balls: (gap) => row(1, gap),
    go: aim,
  },
  'a slide under a crate': {
    solids: (bounce, gap) => [level(SLIDE, bounce), crate(gap)],
    balls: (gap) => [[0, 35 + R + 2 * gap, R]],
    go: aim,
  },
  'a carried bar': {
    solids: (bounce) => [level({ is: 'carried', at: [0, 0, 0] }, bounce)],
    balls: (gap) => row(1, gap),
    go: (physics, speed) => {
      const [x, y] = physics.where('plunger').at
      physics.carry('plunger', { at: [x, y + speed * 1000 * STEP], angle: 0 })
    },
  },
}

function shoot({ solids, balls, go }: Start, bounce: number, speed: number, gap: number): number[] {
  const physics = open([{ ...floor(), grip: 0 }, ...solids(bounce, gap)], slope(6.5), 2)
  for (const at of balls(gap)) physics.add({ at })
  if (gap === 0) for (let step = 0; step < 60; step++) physics.step()
  for (let step = 0; step < 4; step++) {
    go(physics, speed)
    physics.step()
  }
  return physics.balls.map(({ vy }) => vy)
}

for (const [name, start] of Object.entries(STARTS))
  test(`${name} that starts at once shoots a ball that lies on it as fast as one with a gap of 0.01 mm`, () => {
    for (const bounce of [0, 0.3, 0.8])
      for (const speed of [0.1, 2.4]) {
        const lies = shoot(start, bounce, speed, 0)
        const near001 = shoot(start, bounce, speed, 0.01)
        lies.forEach((vy, i) => {
          const what = `bounce ${bounce}, ${speed} m/s, ball ${i}: ${vy} m/s, and ${near001[i]} with a gap`
          // Gravity takes a little for as long as the way through the gap lasts.
          assert.ok(near(vy, near001[i]!, 0.004), what)
        })
      }
  })

test('the bounce of a plunger counts once', () => {
  for (const bounce of [0, 0.3, 0.8]) {
    const [vy = 0] = shoot(STARTS['a slide']!, bounce, 2.4, 0)
    // The slope takes less than 5 mm/s in each of the 4 steps.
    assert.ok(near(vy, 2.4 * (1 + bounce), bounce === 0 ? 0.005 : 0.026), `bounce ${bounce}: ${vy} m/s`)
  }
})

test('a lift that starts, turns around, and stops gently carries its ball without a hop', () => {
  // A tenth of gravity at most, in a corner with a wall, and with a second ball that leans on both.
  const lift = solid('lift', { is: 'floor', z: 0, outline: [[-100, -100], [100, -100], [100, 100], [-100, 100]] }, { motion: { is: 'slide', along: [0, 0, 1] }, bounce: 0.9, grip: 0.2 }) // prettier-ignore
  const side = solid(
    'side',
    wall(
      [
        [-100, -20],
        [100, -20],
      ],
      THICK,
      -200,
      400,
    ),
  )
  const physics = open([lift, side], [0, -1.11, -9.74], 2)
  physics.add({ at: [0, -20 + THICK + R, R] })
  physics.add({ at: [2 * R, -20 + THICK + R, R] })
  for (let step = 0; step < 60; step++) physics.step()
  const HEIGHT = 50
  const turns = Math.sqrt(0.974 / (HEIGHT / 1000)) * STEP
  for (let step = 1; step < 960; step++) {
    const height = HEIGHT * (1 - Math.cos(step * turns))
    physics.aim('lift', height)
    physics.step()
    for (const { z } of physics.balls) assert.ok(near(z - height, R, 0.03), `step ${step}: ${z - height - R} mm above the lift`)
  }
})
