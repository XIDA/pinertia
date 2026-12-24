// A ball knocks a gate off its stop into another ball that lies on its other side. No speed may come from nothing.
import assert from 'node:assert/strict'
import test from 'node:test'
import { open, R, solid, state, STILL, wall } from './support.ts'

test('a gate at its stop between two balls passes a hit on, and adds nothing', () => {
  for (const tipWeight of [0.02, 0.05, 0.2, 1])
    for (const speed of [0.5, 3, 10])
      for (const place of [-20, -40, -55]) {
        // It hangs down from its axis and can only turn to the right, where a ball lies on it.
        const motion = { is: 'hinge', at: [0, 0, 0], stops: [0, 90], tipWeight } as const
        const gate = solid('gate', wall([[0, 0], [0, -60]], 2), { bounce: 0.5, motion }) // prettier-ignore
        const physics = open([gate], STILL, 2)
        physics.add(state([R + 2, place, 20]))
        physics.add(state([-R - 3, -45, 20], [speed, 0, 0]))
        const energy = (): number => physics.balls.reduce((sum, { vx, vy, vz }) => sum + vx * vx + vy * vy + vz * vz, 0)
        for (let i = 0; i < 60; i++) {
          physics.step()
          const share = energy() / speed ** 2
          assert.ok(share <= 1 + 1e-9, `weight ${tipWeight}, ${speed} m/s, ball at ${place}: ${share} times the energy`)
        }
      }
})
