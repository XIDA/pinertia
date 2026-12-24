// Checks that no ball is put into another ball.
import assert from 'node:assert/strict'
import type { XYZ } from '../src/index.ts'
import { open, R, solid, state, STILL, wall } from './support.ts'

const line = solid('wall', wall([[0, 50], [0, 150]])) // prettier-ignore

export function refusesTakenPlaces(): void {
  const physics = open([line], STILL, 4)
  const first = physics.add(state([0, 0, 20]))
  const beside: XYZ = [2 * R, 0, 20]
  const taken: XYZ = [R, 0, 20]
  assert.equal(physics.isFree(beside, R), true, 'balls may touch')
  assert.equal(physics.isFree(taken, R), false)
  assert.equal(physics.isFree([2 * R, 0, 20], R + 1), false, 'a larger ball needs more room')
  assert.equal(physics.isFree([1, 0, 20], R, first), true, 'a ball is not in its own way')
  assert.equal(physics.isFree([0, 100, 20], R), false, 'a solid is there')
  assert.throws(
    () => physics.add(state(taken)),
    /A new ball: it cannot be at 13.5, 0, 20, because ball 1 is there\.\nFix: wait until the place is free, see `isFree`\.$/,
  )
  const second = physics.add(state(beside))
  assert.throws(() => physics.place(second, state([1, 0, 20])), /Ball 2: [^\n]+ ball 1 is there\.\nFix: wait/)
  assert.equal(physics.balls.length, 2, 'nothing has changed')
  assert.equal(physics.balls.at(-1)!.x, 2 * R)
  physics.place(second, state([2 * R + 1, 0, 20]))
  physics.hold(first, true)
  assert.equal(physics.isFree(taken, R), false)
  assert.throws(() => physics.add(state(taken)), /ball 1 is there/)
  physics.remove(first)
  assert.equal(physics.isFree([0, 0, 20], R), true)
  physics.add(state([0, 0, 20]))
  physics.free()
}
