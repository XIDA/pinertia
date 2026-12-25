// The table that fills with balls: nothing leaves it, the lower wall brings life back into a pile, and the page adds up the times as it says.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STEPS_PER_SECOND } from 'pinertia'
import { Watch } from 'pinertia/testing'
import { Cost, costOfTen, Crowd, CROWD_TABLE, crowdWords, FRAME, TEN, tickOf } from '../src/table/crowd.ts'
import { read } from './english.ts'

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

test('the newest balls can go again, and those before them stay', () => {
  const crowd = new Crowd()
  const first = crowd.world.balls.map(({ id }) => id)
  crowd.add()
  assert.deepEqual([crowd.balls, crowd.wanted], [10, 20])
  crowd.back(12)
  assert.deepEqual([crowd.balls, crowd.wanted], [10, 12])
  crowd.add()
  play(crowd, 0.5)
  assert.deepEqual([crowd.balls, crowd.wanted], [22, 22])
  crowd.back(10)
  assert.deepEqual(crowd.world.balls.map(({ id }) => id), first)
  assert.equal(crowd.wanted, 10)
})

test('each try begins in the same way', () => {
  const [one, other] = [new Crowd(), new Crowd()]
  play(one, 2)
  play(other, 2)
  assert.deepEqual(one.world.save(), other.world.save())
})

/** Steps that have taken so many ms. */
const costOf = (...times: readonly number[]): Cost => {
  const cost = new Cost()
  for (const ms of times) cost.add(ms)
  return cost
}
const steps = (count: number, ms: number): number[] => Array<number>(count).fill(ms)

test('the cost is for the four steps of a frame of 60 in a second, and one slow step is seen on every screen', () => {
  assert.equal(costOf(...steps(47, 1)).mean, undefined, 'it is too early for a number')
  assert.equal(costOf(...steps(48, 1)).mean, 4)
  // A screen works 8 steps for a frame, or 1 or 2. That changes nothing here.
  for (const at of [100, 101, 102, 103]) assert.equal(costOf(...steps(at, 0.25), 14, ...steps(50, 0.25)).slowest, 14.75)
  const later = costOf(14, ...steps(240, 0.25))
  assert.deepEqual([later.mean, later.slowest], [1, 1], 'what is older than a second does not count any more')
})

test('the time of ten balls is not said of forty', () => {
  const cost = costOf(...steps(200, 0.1))
  cost.change()
  assert.equal(cost.mean, undefined)
  for (let i = 0; i < 48; i++) cost.add(0.4)
  assert.ok(Math.abs(cost.mean! - 1.6) < 1e-9)
  assert.ok(cost.whole < 1)
})

test('a try ends when the engine takes half of each frame, or almost all of three in a row, and it says which one it was', () => {
  const calm = steps(200, 0.25)
  assert.equal(costOf(...calm, ...steps(8, 3.25)).tooMuch, undefined, 'two slow frames happen')
  assert.equal(costOf(...calm, ...steps(12, 3.25)).tooMuch, 'late')
  assert.equal(costOf(...steps(240, FRAME / 8 - 0.02)).tooMuch, undefined)
  assert.equal(costOf(...steps(240, FRAME / 8 + 0.02)).tooMuch, 'half')
})

test('what the page says is never more than it knows', () => {
  const said = (...of: Parameters<typeof crowdWords>): string => read(crowdWords(...of))
  assert.match(said(10, undefined, 0.1), /^10 balls. The page measures/)
  assert.match(said(10, 0, 0.1), /less than 0\.1\u00a0ms .* 99% is left/)
  assert.match(said(50, 1, 0.1), /^50 balls take 1\.0\u00a0ms of a frame of 16\.7\u00a0ms\. 94% is left/)
  assert.match(said(200, FRAME / 2, 0.1), /take 8\.3\u00a0ms .* 50% is left/)
  // The clock of some browsers goes on in whole ms.
  assert.match(said(10, 0.2, 1), /take less than 1\u00a0ms .* 94% is left/)
  assert.match(said(10, 2.2, 1), /take 3\u00a0ms .* 82% is left/, 'both numbers are of the same time')
  assert.equal(said(20, 20.2, 0.1), '20 balls take 20.2\u00a0ms now, and a frame has only 16.7\u00a0ms.')
  assert.match(said(10, 0, 100), /too coarse/)
})

test('the step of a clock is found', () => {
  for (const step of [0.1, 1]) {
    let time = 0
    assert.equal(tickOf(() => Math.floor((time += 0.013) / step) * step), step)
  }
  assert.equal(tickOf(() => 5), Infinity, 'one that stands still does not stop the page')
})

test('the ten balls of the list are measured in pieces', () => {
  const cost = costOfTen()
  let pieces = 1
  let known: ReturnType<typeof cost>
  while (!(known = cost(() => true))) pieces++
  assert.equal(pieces, 8)
  assert.ok(known.ms > 0 && known.ms < FRAME && known.error < 0.1, JSON.stringify(known))
})
