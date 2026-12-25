// The table that fills with balls: nothing leaves it, the lower wall brings life back into a pile, and the page adds up the times as it says.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STEPS_PER_SECOND } from 'pinertia'
import { Watch } from 'pinertia/testing'
import { Cost, costOfTen, Crowd, CROWD_TABLE, crowdWords, FRAME, TEN } from '../src/table/crowd.ts'

const play = (crowd: Crowd, seconds: number): void => {
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
    if (i % 4 === 0) crowd.feed()
    crowd.world.step()
  }
}
/** So fast are the balls in the middle, in m/s. */
const speedOf = ({ world: { balls } }: Crowd): number => balls.reduce((sum, { vx, vy, vz }) => sum + Math.hypot(vx, vy, vz), 0) / balls.length

test('balls come ten at a time, all of them find a place, and none leaves the table', () => {
  const crowd = new Crowd()
  assert.equal(crowd.balls, TEN)
  crowd.add([CROWD_TABLE.right, CROWD_TABLE.low])
  for (let i = 0; i < 9; i++) crowd.add()
  for (let i = 0; i < 12; i++) {
    play(crowd, 0.5)
    for (const { x, y, z } of crowd.world.balls) assert.ok(x > 0 && x < CROWD_TABLE.right && y > 0 && y < CROWD_TABLE.high && z > 0, `${x} ${y} ${z}`)
  }
  assert.equal(crowd.balls, 11 * TEN)
})

test('the lower wall keeps the balls in play, without it they pile up, and then it brings them up again', () => {
  const crowd = new Crowd()
  crowd.add()
  play(crowd, 12)
  assert.ok(speedOf(crowd) > 0.3, `${speedOf(crowd)}`)
  crowd.isKicking = false
  play(crowd, 12)
  assert.ok(speedOf(crowd) < 0.05, `${speedOf(crowd)}`)
  assert.ok(crowd.world.balls.every(({ y }) => y < 60))
  crowd.isKicking = true
  play(crowd, 3)
  assert.ok(speedOf(crowd) > 0.3, `${speedOf(crowd)}`)
})

test('the judge finds no fault on this table, while the balls fly and while they pile up', () => {
  const crowd = new Crowd()
  crowd.add()
  crowd.feed()
  const judge = new Watch(crowd.world)
  for (let step = 0; step < 2 * STEPS_PER_SECOND; step++) {
    if (step === STEPS_PER_SECOND) crowd.isKicking = false
    assert.equal(judge.step(), undefined, `step ${step}`)
  }
})

test('each try begins in the same way', () => {
  const [one, other] = [new Crowd(), new Crowd()]
  play(one, 2)
  play(other, 2)
  assert.deepEqual(one.world.save(), other.world.save())
})

test('the cost is for one frame of 60 in a second, on every screen', () => {
  // 1 ms for each step, on screens with 240, 60, and 30 frames in a second.
  for (const steps of [1, 4, 8]) {
    const cost = new Cost()
    for (let i = 0; i < STEPS_PER_SECOND / 2 - 8; i += steps) cost.add(steps, steps)
    assert.equal(cost.mean, undefined, 'it is too early for a number')
    for (let i = 0; i < 16; i += steps) cost.add(steps, steps)
    assert.deepEqual([cost.mean, cost.slowest], [4, 4])
  }
  const cost = new Cost()
  for (let i = 0; i < 60; i++) cost.add(i === 5 ? 7 : 1, 4)
  assert.deepEqual([cost.mean!.toFixed(2), cost.slowest], ['1.10', 7])
  // What is older than a second does not count any more.
  for (let i = 0; i < 6; i++) cost.add(1, 4)
  assert.deepEqual([cost.mean, cost.slowest], [1, 1])
})

test('a try ends when the engine takes half of each frame, or almost all of three in a row', () => {
  const after = (...times: number[]): boolean => {
    const cost = new Cost()
    for (const ms of times) cost.add(ms, 4)
    return cost.isTooMuch
  }
  const calm = Array<number>(60).fill(1)
  assert.equal(after(...calm, 15, 15), false, 'two slow frames happen')
  assert.equal(after(...calm, 15, 15, 15), true)
  assert.equal(after(...Array<number>(60).fill(FRAME / 2 - 0.1)), false)
  assert.equal(after(...Array<number>(60).fill(FRAME / 2 + 0.1)), true)
})

test('what the page says is never too good', () => {
  assert.match(crowdWords(10, undefined), /^10 balls\. /)
  assert.match(crowdWords(10, 0), /less than 0\.1 ms .* 99% is left/)
  assert.match(crowdWords(50, 1), /^50 balls take 1\.0 ms of a frame of 16\.7 ms\. 94% is left/)
  assert.match(crowdWords(200, FRAME / 2), /take 8\.3 ms .* 50% is left/)
})

test('the ten balls of the list are measured in pieces', () => {
  const cost = costOfTen()
  let pieces = 1
  let ms: number | undefined
  while ((ms = cost(() => true)) === undefined) pieces++
  assert.equal(pieces, 20)
  assert.ok(ms > 0 && ms < FRAME, `${ms}`)
})
