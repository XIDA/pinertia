// What the wall of 0.1 mm says is true: it is played here without a picture.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STEPS_PER_SECOND } from 'pinertia'
import { firstSpeed, fly, ManyShots, manyWords, RADIUS, slowerIn, SPEEDS, START, THICK, wallAt } from '../src/table/thin.ts'
import { read } from './english.ts'
import { chanceOf } from './play-hero.ts'

test('no ball goes through the thin wall, at any speed that the slider offers', () => {
  for (let speed = SPEEDS.least; speed <= SPEEDS.most; speed++) {
    const { way, hit } = fly(speed, -400, 200)
    assert.ok(way.every(({ x }) => x <= 200 - RADIUS - THICK / 2 + 0.001), `${speed} m/s`)
    assert.ok(hit.time >= (hit.step - 1) / STEPS_PER_SECOND && hit.time <= hit.step / STEPS_PER_SECOND)
    assert.ok(Math.abs(hit.speed - speed) < 0.001)
  }
})

test('in a window of any width, the first ball shows why a look only at the end of each step is not enough', () => {
  for (let width = 280; width < 3600; width += 10) {
    const speed = firstSpeed(width)
    const { isSeen, hit } = fly(speed, START, wallAt(width))
    assert.ok(!isSeen && hit.step > 1 && speed < 80, `${width} mm: ${speed} m/s, step ${hit.step}`)
  }
})

test('a flight ends where the ball comes back to its start', () => {
  for (const speed of [20, 60, 113, 300]) {
    const { way, hit } = fly(speed, START, wallAt(330))
    const { time, x } = way.at(-1)!
    const back = (wallAt(330) - RADIUS - THICK / 2 - START) / (speed * 0.8 * 1000)
    assert.equal(x, START)
    assert.ok(Math.abs(time - (hit.time + back)) < 1e-5, `${speed} m/s: ${time} s`)
  }
})

test('many shots at the thin wall: each hits it, none goes through, and all of it is in the picture', () => {
  for (const most of [120, 600]) {
    const many = new ManyShots(most, chanceOf(11))
    const shots = Array.from({ length: 2000 }, () => many.shoot())
    for (const { from, to, isThrough } of shots) {
      assert.ok(to && !isThrough, `from ${from}`)
      assert.ok(Math.abs(to[0] + RADIUS + THICK / 2) < 0.001, `it is at the wall: ${to}`)
      for (const [x, y] of [from, to]) assert.ok(x >= -most && x < 0 && Math.abs(y) < 60, `${x}, ${y}`)
    }
    assert.match(read(manyWords(shots, 0.5)), /^2,000 balls, one after the other, each with another speed \(20 to 300\u00a0m\/s\), place, and direction: 2,000 hits, 0 through\. That was \d+ seconds of game, and your device needed 0\.50 seconds for it\.$/)
  }
  // It counts what happened, and not what should happen.
  assert.match(read(manyWords([{ from: [-9, 0], to: undefined, isThrough: true, steps: 240 }])), /^1 balls.* 0 hits, 1 through\.$/)
})

test('a faster ball is always shown faster, and the slowest one needs a few seconds', () => {
  for (let width = 280; width < 3600; width += 40) {
    const shown = (speed: number): number => fly(speed, START, wallAt(width)).hit.time * slowerIn(width)
    assert.ok(shown(SPEEDS.least) > 2 && shown(SPEEDS.least) < 5, `${width} mm: ${shown(SPEEDS.least)} s`)
    assert.ok(shown(SPEEDS.most) < shown(60) / 4 && shown(SPEEDS.most) > 0.1, 'one still sees the fastest one')
  }
})
