// The game may not move a pushed solid in the middle of a step, and what bounces off a held one follows the state of now, not the old one.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { hitShape } from '../src/solver/hit-shape.ts'
import { box, LEVEL, pushed } from './pushed-shapes.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { near, open, R, solid, state, STEP, wall } from './support.ts'

const inside = (physics: World): SolverWorld => (physics as unknown as { solver: SolverWorld }).solver

test('nothing moves a pushed solid in the middle of a step: each such call is a clear error, and the solid goes on as before', () => {
  const calls: Record<string, (physics: World) => void> = {
    push: (now) => now.push('it', [12, 0, 0]),
    pull: (now) => now.pull('it', [12, 0, 0]),
    switch: (now) => now.switch('it', false),
    jump: (now) => now.jump('it', { at: [0, 0], angle: 0 }),
  }
  for (const [name, call] of Object.entries(calls)) {
    let message = ''
    const decide = (): 'bounce' => {
      try {
        call(physics)
      } catch (error) {
        message = (error as Error).message
      }
      return 'bounce'
    }
    const bell = solid('bell', wall([[-500, 0], [-500, 100]], 5), { decide }) // prettier-ignore
    const physics: World = open([bell, pushed('it', [300, 0], box(-20, -20, 20, 20))], LEVEL, 1)
    physics.add(state([-500 + 5 + R + 5, 50, R], [-10, 0, 0]))
    physics.push('it', [1, 0, 0])
    physics.step()
    assert.match(message, new RegExp(`calls \`${name}\` in the middle of a step[^]*Fix: `))
    assert.deepEqual(physics.where('it').velocity, [1, 0], name)
    assert.ok(near(physics.where('it').at[0], 300 + 1000 * STEP, 1e-9), name)
  }
})

test('what a held one did before does not change the bounce', () => {
  const after = (heldPull: number, isBallHeld: boolean): readonly number[] => {
    const physics = open([pushed('it', [0, 0], box(-20, -20, 20, 20))], LEVEL)
    physics.add(state([-25 - R, 0, R], [isBallHeld ? 0 : 2, 0, 0]))
    const { balls } = Object.assign(inside(physics), { stepLength: STEP })
    const [it, ball] = [balls.find(({ outline }) => outline)!, balls.find(({ outline }) => !outline)!]
    if (isBallHeld) it.vx = -2
    Object.assign(isBallHeld ? ball : it, { held: true, ax: heldPull })
    hitShape(inside(physics), balls.indexOf(it), balls.indexOf(ball))
    return [it.vx, ball.vx, ball.vy, ball.vz]
  }
  for (const isBallHeld of [true, false]) {
    const right = after(0, isBallHeld)
    for (const heldPull of [300, -300]) assert.deepEqual(after(heldPull, isBallHeld), right)
  }
})
