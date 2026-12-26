// What the page says of the loop is what the ball does, from every height that the slider offers. The numbers are measured here a second time, from the places of the ball.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, STEPS_PER_SECOND, type XYZ } from 'pinertia'
import { Watch } from 'pinertia/testing'
import { FAR, HEIGHTS, IDEAL, leastHeight, LOOP_AREA, LoopTable, loopWords, MIDDLE, RADIUS, ROAD } from '../src/table/loop.ts'
import { read } from './english.ts'

const table = new LoopTable()
const least = leastHeight(table)
const heights = Array.from({ length: HEIGHTS.most - HEIGHTS.least + 1 }, (_, i) => HEIGHTS.least + i)
/** The height of the middle of the loop. */
const CENTER = FAR + RADIUS

const gapAt = ([x, , z]: XYZ): number => FAR - Math.hypot(x - MIDDLE, z - CENTER)
const isInUpperHalf = ([x, , z]: XYZ): boolean => z > CENTER && Math.abs(x - MIDDLE) < FAR + 1

/** All places of the ball until it lies still, for each height. */
const runs = heights.map((height) => {
  table.put(height)
  const places = [table.at]
  while (!table.isStill) {
    assert.ok(places.length < 12 * STEPS_PER_SECOND, `${height} mm: it still rolls`)
    table.step()
    places.push(table.at)
  }
  return { height, places }
})

/** The number in the words that stands there, or a fault. */
function numberIn(words: string, pattern: RegExp): number {
  const [, found] = pattern.exec(words) ?? []
  assert.ok(found, `${pattern} is not in: ${words}`)
  return Number(found)
}

test('the ball needs a little more height than without any loss of energy, and gets around from every greater one', () => {
  console.log(`it needs ${least} mm, and ${IDEAL.toFixed(1)} mm without any loss`)
  assert.ok(least > IDEAL && least < IDEAL * 1.2)
  assert.ok(least + 3 < HEIGHTS.most, 'the first ball gets around, and one can also start higher')
  for (const height of heights) {
    const { isAround } = table.try(height)
    // One limit, and not one mm that does it and the next one that does not. Fix: choose another `OFF` in loop.ts.
    assert.equal(isAround, height >= least, `${height} mm`)
  }
})

test('the words and the line are what the ball does', () => {
  const seen = { around: 0, almost: 0, lands: 0, falls: 0 }
  for (const { height, places } of runs) {
    const one = table.try(height)
    const words = read(loopWords(height, one))
    const say = `${height} mm: ${words}`
    assert.ok(one.way.length > 100 && one.way.every((place, i) => String(place) === String(places[i])), say)
    assert.equal(numberIn(words, /^From (\d+)\u00a0mm,/), height)
    assert.ok(Math.abs(places[0]![2] - RADIUS - height) < 1e-9, `${say} It starts at another height.`)

    const up = places.findIndex((place) => isInUpperHalf(place) && place[0] > MIDDLE)
    /** The first step after the ball has gone through the lowest place of the loop to the right for the second time. */
    const out = places.findIndex(([x, , z], i) => i > up && x > MIDDLE && places[i - 1]![0] <= MIDDLE && z < CENTER)
    /** The highest place on the other ramp. */
    const turn = places.reduce((best, [x, , z], i) => (x > MIDDLE + FAR + 40 && (best < 0 || z > places[best]![2]) ? i : best), -1)
    const other = turn < 0 ? 0 : places[turn]![2] - RADIUS
    const gap = Math.max(...places.slice(up, out).map(gapAt))

    // The line ends where the legend says: where the ball turns around on the other ramp, or where it is down again or lies still.
    const end = one.way.length - 1
    const goesRight = (i: number): boolean => places[i]![0] > places[i - 1]![0]
    const isTurn = !goesRight(end) && places.slice(out, end).every((_, i) => goesRight(out + i))
    const isDown = places[end]![2] - RADIUS < 3 || end === places.length - 1
    assert.ok(one.other > 0 ? out > 0 && isTurn : isDown, `${say} The line ends at ${places[end]}.`)

    const fall = Math.max(...one.way.slice(up, one.other > 0 ? out : undefined).map(gapAt))
    assert.ok(Math.abs(one.falls - fall) < 1e-9, `${say} It says ${one.falls.toFixed(2)} mm from the floor, and it is ${fall.toFixed(2)}.`)

    assert.equal(one.leaves === undefined, /gets around/.test(words), `${say} The mark.`)
    if (one.leaves) {
      const at = one.way.indexOf(one.way.find((place) => String(place) === String(one.leaves))!)
      const off = places.findIndex((place, i) => i > at && gapAt(place) > 0.7)
      assert.ok(at > 0 && gapAt(one.leaves) < 0.02 && off > at, say)
      assert.ok(places.slice(at + 1, off).every((place) => gapAt(place) >= 0.02), `${say} It touches the floor again after the mark.`)
      assert.ok(isInUpperHalf(one.leaves) && one.leaves[0] > MIDDLE, `${say} The mark is not before the top.`)
    }
    if (/gets around/.test(words)) {
      seen.around++
      assert.ok(gap <= 0.7 && !one.leaves, say)
      const top = places.findIndex(([x, , z], i) => i > up && x <= MIDDLE && z > CENTER)
      const speed = (Math.hypot(...places[top]!.map((x, i) => x - places[top - 1]![i]!)) * STEPS_PER_SECOND) / 1000
      assert.ok(Math.abs(numberIn(words, /still has ([\d.]+)\u00a0m\/s/) - speed) < 0.02, `${say} It has ${speed} m/s.`)
      // Fast enough for its weight.
      assert.ok(speed ** 2 > 9.81 * (FAR / 1000), say)
      assert.equal(numberIn(words, /only (\d+)\u00a0mm high/), Math.round(other), say)
      assert.match(words, /falls out on its way back/)
      assert.ok(Math.max(...places.slice(turn).filter(isInUpperHalf).map(gapAt)) > RADIUS, `${say} It does not fall out.`)
      assert.ok(places.slice(turn).every(([x]) => x > MIDDLE - FAR - 60), `${say} It comes back through the loop.`)
    } else if (/almost fast enough/.test(words)) {
      seen.almost++
      assert.ok(gap > 0.7 && gap < 1.5 && other > 100, say)
      const less = numberIn(words, /less than (\d+)\u00a0mm away/)
      assert.ok(gap < less && gap >= less - 1, `${say} It gets ${gap.toFixed(2)} mm away.`)
    } else if (/lands on it again/.test(words)) {
      seen.lands++
      assert.equal(numberIn(words, /up to (\d+)\u00a0mm away/), Math.round(gap), say)
      assert.ok(gap < 2 * RADIUS && other > 50, say)
    } else {
      seen.falls++
      assert.match(words, /and falls\.$/)
      assert.ok(one.other === 0 || gap > 2 * RADIUS, `${say} It lands again.`)
      assert.ok(Math.max(...places.filter(isInUpperHalf).map(gapAt)) > 5, say)
    }
  }
  console.log(seen)
  assert.ok(Object.values(seen).every((times) => times > 1))
})

test('every ball stays on the track and comes to rest', () => {
  const isInside = ([x, y, z]: XYZ): boolean => x > LOOP_AREA.left && x < LOOP_AREA.right && z > 0 && z < LOOP_AREA.high && y > -100 && y < 10
  for (const { height, places } of runs) assert.ok(places.every(isInside), `${height} mm`)
  console.log(`the longest one rolls for ${(Math.max(...runs.map(({ places }) => places.length)) / STEPS_PER_SECOND).toFixed(1)} s`)
})

test('without any loss of energy, a ball needs the height from the calculation', () => {
  // The same loop without a shift to the side, so that no side wall touches the ball. It ends a little after the top, above the ramp.
  const isAround = (height: number): boolean => {
    const world = createWorld()
    world.gravity = [0, 0, -9.81]
    world.put({ id: 'track', shapes: [{ ...ROAD, width: 100, side: 0, pieces: [...ROAD.pieces.slice(0, 3), { up: 250, radius: CENTER }] }], bounce: 0, grip: 1 })
    table.put(height)
    const { x, z } = table.world.ball(table.ball)!
    const ball = world.add({ at: [x, ROAD.at[1], z] })
    for (let step = 0; step < 3 * STEPS_PER_SECOND; step++) {
      world.step()
      const now = world.ball(ball)!
      const place: XYZ = [now.x, now.y, now.z]
      if (!isInUpperHalf(place)) continue
      // It must stay on the road until 50° after the top.
      if (gapAt(place) > 0.5) return false
      if (now.x < MIDDLE - FAR * 0.77) return true
    }
    return false
  }
  assert.equal(isAround(Math.ceil(IDEAL) + 1), true)
  assert.equal(isAround(Math.floor(IDEAL) - 1), false)
})

test('the judge finds no fault in the loop', () => {
  for (const height of [HEIGHTS.least, 150, 180, least, HEIGHTS.most]) {
    table.put(height)
    const watch = new Watch(table.world)
    for (let step = 0; step < 3 * STEPS_PER_SECOND; step++) table.step(() => assert.equal(watch.step(), undefined))
  }
})
