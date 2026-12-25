// The way of a new ball, and the sleep of the table.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import './fake-page.ts'
import { createWorld, STEPS_PER_SECOND, type XY } from 'pinertia'
import { freeAt, GOAL, Hero, heroSolids, RAIL } from '../src/table/hero.ts'
import { rise } from '../src/table/hero-view.ts'
import { DISTANCE, LEAN } from '../src/table/lens.ts'
import { HOME, LAST_DOT, LETTERS, onTable } from '../src/table/logo.ts'
import { geometryOf } from '../src/table/mesh.ts'
import { chanceOf, layoutAt, TALL, WIDE } from './play-hero.ts'

/** The outline of the swoosh in docs/logo-light.svg, as points in units of the logo. Its round end, which the ball covers, is left out. */
const swoosh = ((): XY[] => {
  const [, path] = / d="(M[^"]*A[^"]*)"/.exec(readFileSync(join(import.meta.dirname, '../../docs/logo-light.svg'), 'utf8'))!
  const points: XY[] = []
  let at: XY = [0, 0]
  for (const [, command, rest] of path!.matchAll(/([MCA])([^MCAZ]*)/g)) {
    const numbers = rest!.trim().split(/[ ,]+/).map(Number)
    if (command === 'C')
      for (let i = 0; i < numbers.length; i += 6) {
        const [a, b, c, d, x, y] = numbers.slice(i, i + 6) as [number, number, number, number, number, number]
        for (let t = 0.05; t <= 1.001; t += 0.05) {
          const mix = (p: number, q: number, r: number, s: number): number => (1 - t) ** 3 * p + 3 * (1 - t) ** 2 * t * q + 3 * (1 - t) * t * t * r + t ** 3 * s
          points.push([mix(at[0], a, c, x), mix(at[1], b, d, y)])
        }
        at = [x, y]
      }
    else {
      at = numbers.slice(-2) as unknown as XY
      points.push(at)
    }
  }
  return points
})()
/** So far from this place to the outline, less than 0 inside of it. */
function outOfSwoosh([x, y]: XY): number {
  let isInside = false
  let least = Infinity
  swoosh.forEach(([x1, y1], i) => {
    const [x2, y2] = swoosh.at(i - 1)!
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) isInside = !isInside
    const long = (x2 - x1) ** 2 + (y2 - y1) ** 2
    const share = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / long))
    least = Math.min(least, Math.hypot(x - x1 - share * (x2 - x1), y - y1 - share * (y2 - y1)))
  })
  return isInside ? -least : least
}

test('a new ball leaves the dot of the last i, rolls along the swoosh, and comes home into the P, which closes around it', () => {
  for (const [width, height] of [...WIDE, ...TALL]) {
    const layout = layoutAt(width, height)
    const { scale, left, top } = layout.logo
    // Also when the P was hit: then it stays down, and the ball lies in its print.
    for (const isDown of [false, true]) {
      const hero = new Hero(layout)
      const where = `${width} x ${height}${isDown ? ', P down' : ''}`
      if (isDown) {
        hero.down.add('P')
        hero.world.switch('P', false)
      }
      let [last, highest, first] = [{ x: 0, y: 0 }, 0, undefined as XY | undefined]
      while (hero.phase !== 'home') {
        hero.step()
        if (hero.phase !== 'rolling') continue
        const { x, y, radius } = hero.world.balls[0]!
        const at: XY = [(x - left) / scale, (top - y) / scale]
        first ??= at
        ;[last, highest] = [{ x, y }, Math.max(highest, y + radius)]
        assert.deepEqual(hero.world.hits.filter(({ solid }) => solid !== 'floor').map(({ solid }) => solid), [], `${where}: it touches nothing on its way`)
        // In the last part, the P covers the swoosh.
        if (hero.since < layout.roll * 0.9) assert.ok(outOfSwoosh(at) < 0.5, `${where}: ${at} is ${outOfSwoosh(at)} beside the swoosh`)
      }
      assert.ok(Math.hypot(first![0] - LAST_DOT.at[0], first![1] - LAST_DOT.at[1]) < 3, where)
      const [x, y] = onTable(layout.logo, HOME.at)
      const off = Math.hypot(last.x - x, last.y - y)
      assert.ok(off < 6, `${where}: it is ${off.toFixed(1)} mm off`)
      assert.ok(highest < layout.ceiling - 3, 'it stays under the upper wall')
      assert.equal(hero.world.solids.some(({ id }) => id === 'P') && hero.world.isOn('P'), !isDown, `${where}: the P stands, if nobody has hit it`)
      assert.equal(hero.isOpen, false)
      assert.equal(hero.down.has('P'), isDown, 'a ball that comes home hits nothing')
      // And out at the open foot, without a touch of the P.
      while ((hero.phase as string) !== 'play') hero.step()
      for (let step = 0; step < STEPS_PER_SECOND / 4; step++) {
        hero.step()
        assert.ok(!hero.world.hits.some(({ solid }) => solid === 'P'), `${where}: it leaves through the open foot`)
      }
    }
  }
})

test('the P does not come up again in front of a ball that rolls into it', () => {
  const hero = new Hero(layoutAt(1440, 900))
  while (hero.phase !== 'rolling' || !hero.isOpen) hero.step()
  hero.down.add('P')
  hero.begin()
  Object.assign(hero, { isPlayed: false })
  hero.begin()
  for (let step = 0; step < 2 * STEPS_PER_SECOND && hero.phase === 'rolling'; step++) {
    hero.step()
    if (hero.phase === 'rolling') assert.ok(hero.isOpen)
    assert.ok(!hero.world.hits.some(({ solid }) => solid === 'P'))
  }
  assert.equal(hero.phase, 'home')
})

test('a ball that nobody plays goes to sleep in the P, and a press wakes it up', () => {
  const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(3))
  // The table lets each of its three balls go after 30 seconds. In 240 games at six sizes, all three together were gone after 102 seconds at the latest.
  for (let step = 0; step < 3 * 40 * STEPS_PER_SECOND && !hero.isAsleep; step++) hero.step()
  assert.ok(hero.isAsleep)
  hero.press('left', true)
  assert.ok(!hero.isAsleep)
  for (let step = 0; step < STEPS_PER_SECOND; step++) hero.step()
  assert.equal(hero.phase, 'play')
})

test('the first player gets back the letters that the table has hit alone, and a finger that only scrolls does not', () => {
  const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(3))
  while (hero.down.size < 2) hero.step()
  hero.press('left', true)
  hero.press('left', false)
  for (let step = 0; step < 20; step++) hero.step()
  assert.ok(hero.down.size >= 2 && !hero.isPlayed)
  hero.begin()
  assert.equal(hero.down.size, 0)
  // A letter under the ball waits until the ball is gone.
  for (let step = 0; step < STEPS_PER_SECOND / 2; step++) hero.step()
  assert.ok(LETTERS.every((letter) => hero.world.isOn(letter) || hero.down.has(letter)))
  for (let step = 0; hero.down.size < 1; step++) {
    assert.ok(step < 60 * STEPS_PER_SECOND, 'some press sends the ball up')
    hero.press('left', step % 113 < 40)
    hero.step()
  }
  hero.begin()
  for (let step = 0; step < 20; step++) hero.step()
  assert.ok(hero.down.size > 0, 'later, it changes nothing')
})

test('a bumper and the wall or the round corner above it do not keep a ball', () => {
  for (const [width, height] of [...WIDE, ...TALL]) {
    const layout = layoutAt(width, height)
    const bumper = heroSolids(layout).find(({ id }) => id === 'bumper 1')
    const shape = bumper?.shapes[0]
    if (shape?.is !== 'wall') continue
    const [x, y] = shape.path[0]!
    const away = shape.thick! / 2 + layout.radius + 1
    // Only up: below it, the way is free.
    for (let angle = 0; angle <= 180; angle += 3) {
      const hero = new Hero(layout, {}, chanceOf(angle + 1))
      while (hero.phase !== 'play') hero.step()
      const to: XY = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
      hero.world.place(hero.world.balls[0]!.id, { at: [x + away * to[0], y + away * to[1], layout.radius], velocity: [1.6 * to[0], 1.6 * to[1], 0] })
      // The last hit of this bumper before the ball meets anything else to play with.
      let last = 0
      for (let step = 0; step < 12 * STEPS_PER_SECOND && hero.phase === 'play'; step++) {
        hero.step()
        const met = hero.world.hits.map(({ solid }) => solid).filter((solid) => !/^(floor|rails|fence)$/.test(solid))
        if (met.includes('bumper 1')) last = step
        else if (met.length > 0) break
      }
      assert.ok(last < 6 * STEPS_PER_SECOND, `${width} x ${height}, to ${angle} degrees: it is still there after ${(last / STEPS_PER_SECOND).toFixed(1)} s`)
    }
  }
})

test('while everything stands, each press gives one ball, and then the table rests again', () => {
  const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(3))
  hero.rest()
  let balls = 0
  /** Plays until it rests, and counts the balls that start. The hand lets go after a quarter of a second, or a ball could lie on the raised flipper for ever. `isTwice`: another button goes down while the first ball is in play. */
  const play = (isTwice: boolean): number => {
    balls = 0
    hero.isOneByOne = true
    hero.press('left', true)
    hero.begin()
    for (let step = 0, last = hero.phase; step < 90 * STEPS_PER_SECOND && !hero.isAsleep; step++) {
      hero.step()
      if (step === STEPS_PER_SECOND / 4) hero.press('left', false)
      if (hero.phase === 'play' && last !== 'play') balls++
      if (isTwice && hero.phase === 'play') hero.press('right', step % 60 < 10)
      last = hero.phase
    }
    assert.ok(hero.isAsleep)
    return balls
  }
  assert.deepEqual([play(false), play(true), play(false)], [1, 1, 1])
})

test('a win counts only for somebody who plays, and who comes back later begins again', () => {
  const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(3))
  hero.begin()
  hero.press('left', true)
  hero.press('left', false)
  // Nobody presses anything any more. After the ball that somebody has played, the table only shows itself.
  let starts = 0
  for (let step = 0, last = hero.phase; starts < 2 && step < 90 * STEPS_PER_SECOND; step++) {
    hero.step()
    if (hero.phase === 'play' && last !== 'play') starts++
    if (starts === 1) assert.ok(hero.isPlayed)
    last = hero.phase
  }
  assert.ok(!hero.isPlayed)
})

test('a window that changes its size keeps the letters that are down and the buttons that are held', () => {
  const old = new Hero(layoutAt(1440, 900), {}, chanceOf(5))
  for (let step = 0; old.down.size < 3; step++) {
    if (step % 60 === 0) for (const side of ['left', 'right'] as const) old.press(side, step % 120 === 0)
    old.step()
  }
  old.press('left', true)
  old.press('right', false)
  const next = new Hero(layoutAt(390, 750))
  next.follow(old)
  assert.deepEqual([...next.down], [...old.down])
  for (let step = 0; step < STEPS_PER_SECOND / 4; step++) next.step()
  assert.ok(next.world.moved('left') > 25, 'the left button is still held')
  assert.ok(next.world.moved('right') > 27, 'the right one is not')

  const sleeping = new Hero(layoutAt(1440, 900))
  sleeping.rest()
  const other = new Hero(layoutAt(1000, 900))
  other.follow(sleeping)
  assert.ok(other.isAsleep)
})

test('one sees all of the walls: their tops lean out of the table, but not out of the window or under the menu', () => {
  for (const [width, height] of [...WIDE, ...TALL]) {
    const layout = layoutAt(width, height)
    const { pixels } = layout
    // The first screen may be higher than the window, but the eye goes by the window.
    const eye = { x: 0, y: layout.height - ((0.5 + LEAN) * height) / pixels, z: (DISTANCE * height) / pixels }
    const drawn = ([x, y]: readonly [number, number], high: number): [number, number] => [x, y].map((one, i) => (i ? eye.y : eye.x) + (one - (i ? eye.y : eye.x)) * (eye.z / (eye.z - high))) as [number, number]
    const [least, most] = [layout.height - 56 / pixels - 12, layout.height - 56 / pixels]
    let highest = 0
    let widest = 0
    for (const shape of new Hero(layout).world.solids.find(({ id }) => id === 'rails')!.shapes) {
      if (shape.is !== 'wall') continue
      for (const [x, y] of shape.path) {
        highest = Math.max(highest, drawn([x, y + shape.thick / 2], shape.top)[1])
        widest = Math.max(widest, Math.abs(drawn([Math.abs(x) + shape.thick / 2, y], shape.top)[0]))
      }
    }
    const where = `${width} x ${height}: ${highest.toFixed(1)} of ${most.toFixed(1)} mm high, ${widest.toFixed(1)} of ${(width / pixels / 2).toFixed(1)} mm wide`
    assert.ok(highest < most - 1 && highest > least, where)
    assert.ok(widest < width / pixels / 2 - 1, where)
  }
})

test('a text has free floor as far as the page thinks, and hardly more', () => {
  for (const [width, height] of [...WIDE, ...TALL]) {
    const layout = layoutAt(width, height)
    const rails = heroSolids(layout).find(({ id }) => id === 'rails')!
    const world = createWorld()
    world.put(rails)
    for (const low of [layout.line - 9, layout.slogan - 7, layout.pivot[1] + 40]) {
      const free = freeAt(layout, low)
      for (const x of [free, -free]) {
        assert.ok(world.isFree([x, low, 3], 3), `${width} x ${height}: ${x} at ${low}`)
        assert.ok(!world.isFree([x + Math.sign(x) * 6, low - 6, 3], 3), `${width} x ${height}: there is more room at ${low}`)
      }
    }
  }
})

test('the lower corners meet in the picture: the front of the plate and the walls beside it end at the same height', () => {
  for (const [width, height] of [...WIDE, ...TALL]) {
    const { edge, end } = layoutAt(width, height)
    const { shapes } = new Hero(layoutAt(width, height)).world.solids.find(({ id }) => id === 'rails')!
    const tops = shapes.flatMap((shape) => (shape.is === 'wall' && shape.path.some(([x, y]) => Math.abs(x) === end && y === edge) ? [`${shape.top} ${shape.thick}`] : []))
    assert.ok(tops.length === 3 && new Set(tops).size === 1, tops.join())
  }
})

test('the walls beside the plate meet the rails above them and the front below them', () => {
  for (const [width, height] of [...WIDE, ...TALL]) {
    const layout = layoutAt(width, height)
    const { shapes } = heroSolids(layout).find(({ id }) => id === 'rails')!
    const geometry = geometryOf(shapes)
    const tenth = (high: number): number => Math.round(high * 10) / 10
    const front = Math.max(...shapes.map((shape) => ('top' in shape ? shape.top : 0)))
    rise(geometry, layout)
    const places = geometry.getAttribute('position')
    const topsNear = (y: number): Set<number> => {
      const all = new Set<number>()
      for (let i = 0; i < places.count; i++) if (Math.abs(Math.abs(places.getX(i)) - layout.end) < 3.1 && Math.abs(places.getY(i) - y) < 0.01 && places.getZ(i) > 0) all.add(tenth(places.getZ(i)))
      return all
    }
    assert.deepEqual([...topsNear(layout.pivot[1] + 12)], [RAIL.high])
    // The front has a lower edge, too. Below it, a ball rolls under the plate.
    assert.deepEqual([...topsNear(layout.edge)].sort(), [tenth(front - 4), tenth(front)].sort())
  }
})

test('the lights lie on free floor: under the text, over the flippers, and beside the bumpers', () => {
  let shown = 0
  // The words of the goal are longer in some languages.
  for (const [width, height, half] of [...WIDE, ...TALL].flatMap(([width, height]) => [GOAL.half, 65].map((half) => [width, height, half] as const))) {
    const layout = layoutAt(width, height, 1, 56, half)
    const { lights, light, slogan, pivot, goal, flipperLength } = layout
    if (lights.length === 0) continue
    shown++
    assert.equal(lights.length, LETTERS.length)
    const bumpers = new Hero(layout).world.solids.filter(({ id }) => id.startsWith('bumper')).map(({ shapes: [shape] }) => (shape?.is === 'wall' ? { at: shape.path[0]!, r: shape.thick / 2 } : assert.fail()))
    for (const [i, [x, y]] of lights.entries()) {
      const where = `${width} x ${height}, light ${i + 1}`
      assert.ok(y + light < slogan - 9, `${where} touches the text`)
      assert.ok(y - light > pivot[1] + flipperLength * Math.sin((26 * Math.PI) / 180) - (Math.abs(x) > 30 ? 0 : 20), `${where} is under a flipper`)
      for (const { at, r } of bumpers) assert.ok(Math.hypot(at[0] - x, at[1] - y) > r + light, `${where} is under a bumper`)
      const next = lights[i + 1]
      if (next) assert.ok(Math.hypot(next[0] - x, next[1] - y) > 2 * light, `${where} touches the next one`)
      // The words are a box, and the light is a circle.
      if (goal !== undefined) assert.ok(Math.hypot(Math.max(0, Math.abs(x) - half), Math.max(0, Math.abs(y - goal) - GOAL.high)) >= light + GOAL.free - 1e-9, `${where} touches the words`)
    }
  }
  assert.ok(shown > 24, `only ${shown} windows have lights`)
})
