// What `debugLines` promises beside the surface of the solids: the kinds, the order of the points, the same lists again, and nothing old.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, STEPS_PER_SECOND, type Solid2D, type World, type World2D } from '../src/index.ts'
import { debugLines, type DebugKind, type DebugItem } from '../src/debug.ts'
import { Play } from '../src/play.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { play as playSmall, small } from './small-game.ts'
import { box, LEVEL, pushed } from './pushed-shapes.ts'
import { flipper, floor, open, post, R, sensor, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

const only = (from: Parameters<typeof debugLines>[0], ...kinds: DebugKind[]): readonly DebugItem[] => debugLines(from, kinds)
const kindOf = (world: World | World2D, id: string | number): DebugKind | undefined =>
  debugLines(world).find(({ kind, solid: own, ball }) => (own === id || (own === undefined && ball === id)) && !['axis', 'speed', 'hit', 'contact'].includes(kind))?.kind // prettier-ignore
const near = (a: readonly number[], b: readonly number[], most = 1e-3): void => {
  assert.equal(a.length, b.length)
  for (const [i, one] of a.entries()) assert.ok(Math.abs(one - b[i]!) < most, `${a} is not ${b}`)
}
const start = ({ points }: DebugItem): number[] => [...points.slice(0, points.length / 2)]
const end = ({ points }: DebugItem): number[] => [...points.slice(points.length / 2)]
const steps = (world: World | World2D, count: number): void => {
  for (let i = 0; i < count; i++) world.step()
}

test('each kind is there, and only those that somebody wants', () => {
  const world = open(
    [
      floor(),
      solid('still', post(-100, 0)),
      sensor('light', post(-200, 0)),
      flipper('bat', 0, 0, 1),
      solid('gone', post(-300, 0)),
    ],
    [0, 0, -9.81],
    3,
  )
  world.switch('gone', false)
  const held = world.add(state([0, 300, R]))
  world.hold(held, true)
  world.add(state([200, 100, R]))
  world.add(state([-100, 20, R], [0, -1, 0]))
  debugLines(world)
  steps(world, 10)
  const kinds = new Set(debugLines(world).map(({ kind }) => kind))
  assert.deepEqual([...kinds].sort(), ['axis', 'ball', 'contact', 'held', 'hit', 'moving', 'off', 'sensor', 'speed', 'still'])
  for (const kind of kinds) {
    const some = only(world, kind)
    assert.ok(some.length > 0 && some.every((one) => one.kind === kind), kind)
  }
  assert.deepEqual(only(world), [])
  assert.deepEqual(only(world, 'axis').map(({ solid: id, moves }) => [id, moves]), [['bat', false]]) // prettier-ignore
  for (const { kind, solid: id, ball, layer, moves } of debugLines(world)) {
    assert.ok(id !== undefined || ball !== undefined, `${kind} says what it is of`)
    assert.equal(layer, undefined, 'only 2D has layers')
    assert.equal(moves, !['still', 'axis', 'off', 'sensor'].includes(kind), kind)
  }
})

test('a kind that nobody knows is refused, and the error names the known ones', () => {
  const world = open()
  const circle: Record<string, unknown> = {}
  circle['self'] = circle
  // A hole, and then what has no text of its own or a very long one.
  const odd = [[, 'hit'], [1n], [circle], circle, [Object.create(null)], Object.create(null), [Symbol('hit')], world, createWorld({ is2D: true }), 0] // prettier-ignore
  for (const [i, wrong] of [['hits'], 'hit', [undefined], { kinds: ['hit'] }, null, new Set(['hit']), ...odd].entries())
    assert.throws(
      () => debugLines(world, wrong as unknown as DebugKind[]),
      ({ code, message }: { code: string; message: string }) => {
        assert.equal(code, 'bad-input', message)
        assert.match(message, /still, moving, off, sensor, axis, ball, held, strained, speed, contact, hit/)
        return message.length < 250
      },
      `wrong kinds ${i}`,
    )
  assert.throws(() => debugLines(world, ['ball', 'hits' as DebugKind]), /"hits"/)
  for (const wrong of [undefined, null, {}, { balls: [] }, { ...world }, 'world', { go: () => {} }])
    assert.throws(
      () => debugLines(wrong as unknown as World),
      { code: 'bad-input', message: /createWorld/ },
      JSON.stringify(wrong),
    )
})

test('a world or a `Play` of another version, or with shortened names, is refused with a sentence', () => {
  const refused = (from: unknown, why: string): void =>
    assert.throws(() => debugLines(from as World), { code: 'bad-input', message: /both files of the same version/ }, why)
  for (const is2D of [false, true]) {
    const create = (): World => createWorld({ is2D } as { is2D: false })
    // The oldest ones do not say their version.
    for (const version of [undefined, '0.0.1']) {
      const world = create()
      const engine = is2D ? (world as unknown as { world: RunningWorld }).world : world
      const other = Object.create(engine, { version: { value: version } }) as World
      const from = is2D ? (Object.create(world, { world: { value: other } }) as World) : other
      refused(from, `a world of version ${version}`)
      refused(new Play(from), `a Play of a world of version ${version}`)
    }
    // What a build has shortened is not there under its name.
    for (const name of ['due', 'looks', 'tracks']) {
      const play = new Play(create()) as unknown as Record<string, unknown>
      debugLines(play as unknown as Play)
      delete play[name]
      refused(play, `a Play without ${name}`)
    }
    refused({ go: () => {}, world: create() }, 'an object that is no Play')
  }
})

test('of a ball that is held and squeezed, there is one entry, and `strained` wins', () => {
  const world = open([floor()], SLOPE, 2)
  const id = world.add(state([0, 0, R]))
  world.hold(id, true)
  assert.equal(kindOf(world, id), 'held')
  ;(world as RunningWorld)['strained'] = { ball: id, at: [0, 0, R] }
  ;(world as RunningWorld)['notes']!.add()
  const own = debugLines(world).filter(({ ball }) => ball === id)
  assert.deepEqual(own.map(({ kind }) => kind), ['strained']) // prettier-ignore
})

test('a gate that a ball blocks, and the ball, are strained, and 0.25 s after the end no more', () => {
  const gate = solid('gate', wall([[-60, -60], [-60, 60]]), { motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
  const world = open([floor(), solid('wall', wall([[60, -60], [60, 60]])), gate], [0, 0, -9.81]) // prettier-ignore
  const id = world.add(state([0, 3, R]))
  debugLines(world)
  const drive = (speed: number): void => {
    world.aim('gate', world.moved('gate') + speed * 1000 * STEP)
    world.step()
  }
  while (!world.blocked('gate')) drive(1)
  assert.deepEqual([kindOf(world, 'gate'), kindOf(world, id)], ['strained', 'strained'])
  drive(-0.2)
  const before = [kindOf(world, 'gate'), kindOf(world, id)]
  assert.deepEqual(before, ['strained', 'strained'], 'long enough for an eye')
  for (let i = 0; i < STEPS_PER_SECOND / 4 + 5; i++) drive(-0.2)
  assert.deepEqual([kindOf(world, 'gate'), kindOf(world, id)], ['moving', 'ball'])
})

test('two callers do not mix: a `Play` and its world in turns, and two `Play` for one world', () => {
  const world = open([floor(), flipper('bat', 0, 0, 1)], SLOPE)
  const id = world.add(state([100, 300, R], [2, -1, 0]))
  const [one, other] = [new Play(world), new Play(world)]
  one.go(1.5 * STEP)
  world.power('bat', true)
  other.go(4.25 * STEP)
  const placesOf = (from: World | Play): number[] => only(from, 'ball', 'moving').flatMap(({ points }) => [...points.slice(0, 6)])
  // The first one did not see the last steps, so it draws where everything is.
  const [first, second, third] = [one, other, world].map(placesOf)
  const lists = [one, other, world].map((from) => debugLines(from))
  assert.equal(new Set(lists).size, 3)
  for (const [i, from] of [one, other, world].entries()) assert.deepEqual(placesOf(from), [first, second, third][i])
  assert.notDeepEqual(second, third)
  // And what one of them got is still right after the others have asked.
  const mine = only(one, 'ball')[0]!
  const before = [...mine.points]
  debugLines(other)
  debugLines(world)
  assert.deepEqual([...mine.points], before)
  near(before.slice(0, 2), [one.ball(id)!.at[0] + R, one.ball(id)!.at[1]])
})

test('everything stands where `Play` draws it', () => {
  const pusher = pushed('crate', [150, 100], box(-20, -20, 20, 20), { brake: 0.01 })
  const arm = solid('arm', post(0, 200), { motion: { is: 'carried', at: [0, 200, 0] } })
  const lift = solid('lift', post(-200, 0), { motion: { is: 'slide', along: [0, 0.6, 0.8] } })
  const world = open([floor(), pusher, arm, lift, flipper('bat', 0, 0, 1)], SLOPE, 2)
  const id = world.add(state([-100, 300, R], [1, -1, 0], [500, 300, -900]))
  const play = new Play(world)
  play.go(10 * STEP)
  const at = (kind: DebugKind, solidId?: string): Float32Array =>
    only(play, kind).find(({ solid: own }) => own === solidId)!.points
  const first = new Map(['crate', 'arm', 'lift', 'bat'].map((one) => [one, [...at('moving', one)]]))
  const from = { crate: play.pose('crate'), arm: play.pose('arm'), lift: play.moved('lift') }
  world.push('crate', [0.5, 0.2, 0])
  world.power('bat', true)
  play.go(4.7 * STEP, (step) => {
    world.aim('lift', world.moved('lift') + 3)
    const { at: middle } = world.where('arm')
    world.carry('arm', { at: [middle[0] + 1, middle[1] - 2], angle: 0 })
    step()
  })
  const isMoved = (one: string, by: number[]): void =>
    near([...at('moving', one)].map((x, i) => x - first.get(one)![i]!).slice(0, 3), by) // prettier-ignore
  const [crate, carried] = [play.pose('crate').at, play.pose('arm').at]
  assert.ok(crate[0] - from.crate.at[0] > 3 && play.moved('lift') - from.lift > 6, 'they went on')
  isMoved('crate', [crate[0] - from.crate.at[0], crate[1] - from.crate.at[1], 0])
  isMoved('arm', [carried[0] - from.arm.at[0], carried[1] - from.arm.at[1], 0])
  isMoved('lift', [0, (play.moved('lift') - from.lift) * 0.6, (play.moved('lift') - from.lift) * 0.8])
  const { at: middle } = play.ball(id)!
  near(start(only(play, 'speed')[0]!), middle)
  const { vx, vy, vz } = world.ball(id)!
  near(end(only(play, 'speed')[0]!), [middle[0] + vx * 20, middle[1] + vy * 20, middle[2] + vz * 20])
  // The place of a contact goes with its ball.
  const [touch] = only(play, 'contact').filter(({ ball }) => ball === id)
  near(start(touch!), [middle[0], middle[1], middle[2] - R], 0.01)
  near(end(touch!), [middle[0], middle[1], middle[2] - R + 10], 0.01)
})

test('in each picture, lines stand where Play draws, also between two steps', () => {
  const crate = { shapes: [{ is: 'block', corners: box(130, 80, 170, 120), round: 1 }], bounce: 0.5, grip: 0.3 } as const
  const tall = open([floor(), pushed('crate', [150, 100], box(-20, -20, 20, 20), { brake: 0.01 })], SLOPE)
  tall.add(state([0, 0, R], [2, 3, 0]))
  const flat = createWorld({ gravity: [0, -9.81] })
  flat.put({ id: 'crate', ...crate, motion: { is: 'pushed', at: [150, 100], mass: 2, within: box(-1000, -1000, 1000, 1000) } })
  flat.add({ at: [0, 0], velocity: [2, 5] })
  for (const world of [tall, flat]) {
    world.push('crate', world.is2D ? ([0.7, 1.3] as never) : ([0.7, 1.3, 0] as never))
    const play = new Play(world as World)
    const first = play.pose('crate').at
    const [corner] = only(play, 'moving') as [DebugItem]
    const was = [...corner.points.slice(0, 2)]
    for (let picture = 0; picture < 60; picture++) {
      play.go(0.00731)
      near(start(only(play, 'speed')[0]!), play.ball(1)!.at)
      const { at } = play.pose('crate')
      near([...corner.points.slice(0, 2)], [was[0]! + at[0] - first[0], was[1]! + at[1] - first[1]])
    }
  }
})

test('the first 24 lines of a ball are its circle from above, and the others turn with it', () => {
  const world = open([], STILL)
  const id = world.add(state([10, 20, 30], STILL, [0, 0, 720]))
  const play = new Play(world)
  play.go(STEP)
  play.go(29.5 * STEP)
  const [{ points }] = only(play, 'ball') as [DebugItem]
  assert.equal(points.length, 3 * 24 * 6, 'three circles with 24 lines of 6 numbers')
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [points[i]! - 10, points[i + 1]! - 20, points[i + 2]! - 30]
    assert.ok(Math.abs(Math.hypot(x, y, z) - R) < 1e-3)
    if (i < 24 * 6) assert.ok(Math.abs(z) < 1e-3, 'level')
    // Each line begins where the one before it ends.
    if (i % 6 === 3 && i % (24 * 6) !== 24 * 6 - 3) near([...points.slice(i, i + 3)], [...points.slice(i + 3, i + 6)])
  }
  // It turns around the upright axis, and the second circle begins where its x axis is. In its first picture, it is not turned.
  const angle = 4 * Math.PI * STEP * 29.5
  near([...points.slice(24 * 6, 24 * 6 + 3)], [10 + R * Math.cos(angle), 20 + R * Math.sin(angle), 30], 0.01)
  const [x, y, z, w] = play.ball(id)!.turned
  near([x, y, z, w], [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)])

  const flat = createWorld({ gravity: [0, 0] })
  flat.add({ at: [10, 20], spin: 720 })
  const drawn = new Play(flat)
  drawn.go(STEP)
  drawn.go(29.5 * STEP)
  const own = (debugLines(drawn, ['ball'])[0] as DebugItem).points
  assert.equal(own.length, 25 * 4, 'a circle and a line from its middle')
  for (let i = 0; i < 24 * 4; i += 2) assert.ok(Math.abs(Math.hypot(own[i]! - 10, own[i + 1]! - 20) - R) < 1e-3)
  near([...own.slice(24 * 4)], [10, 20, 10 + R * Math.cos(angle), 20 + R * Math.sin(angle)], 0.01)
})

test('a hit begins at its place and goes away from the solid, 20 mm for each m/s', () => {
  const flat = createWorld({ gravity: [0, 0] })
  flat.put({ id: 'wall', shapes: [{ is: 'wall', path: [[100, -100], [100, 100]], thick: 10 }], bounce: 0.5, grip: 0 }) // prettier-ignore
  flat.add({ at: [70, 0], velocity: [3, 1] })
  debugLines(flat)
  while (flat.hits.length === 0) flat.step()
  const [{ place, away, speed }] = flat.hits as [(typeof flat.hits)[number]]
  const [hit] = debugLines(flat, ['hit']) as [DebugItem]
  assert.deepEqual([hit.solid, hit.ball, hit.points.length], ['wall', 1, 4])
  near(start(hit), place)
  near(end(hit), [place[0] + away[0] * speed * 20, place[1] + away[1] * speed * 20])

  // Between two balls, along the line through both middles.
  const world = open([], STILL, 2)
  world.add(state([0, 0, 0], [4, 0, 0]))
  world.add(state([40, 10, 0]))
  debugLines(world)
  while (world.ballHits.length === 0) world.step()
  const [met] = world.ballHits as [(typeof world.ballHits)[number]]
  const [one] = only(world, 'hit') as [DebugItem]
  assert.deepEqual([one.solid, one.ball], [undefined, met.ball])
  near(start(one), met.place)
  const way = [-Math.sqrt(27 ** 2 - 10 ** 2), -10, 0].map((side) => (side / 27) * met.speed * 20)
  near(end(one), met.place.map((side, axis) => side + way[axis]!), 0.05) // prettier-ignore
})

/** What the events of the last step promise: each hit with a ball, each hit of two solids once, and from its place away from the other one. */
function promised({ hits, pushedHits, ballHits }: World, crates: readonly string[]): (readonly [string, number[]])[] {
  // Of two pushed solids, the one with the smaller id.
  const once = pushedHits.filter(({ solid: id, other }) => crates.includes(id) && !(crates.includes(other) && other < id))
  const all = [
    ...hits.map((hit) => ({ ...hit, name: `${hit.solid} ${hit.ball}` })),
    ...once.map((hit) => ({ ...hit, name: `${hit.solid} undefined` })),
    ...ballHits.map((hit) => ({ ...hit, name: `undefined ${hit.ball}` })),
  ]
  return all.map(({ name, place, away, speed }) => [name, [...place, ...place.map((x, i) => x + away[i]! * speed * 20)]])
}

test('the line of each hit is the one of its event, also between balls and between solids', () => {
  const crates = ['big crate', 'crate']
  const room = wall([[-150, -150], [150, -150], [150, 150], [-150, 150], [-150, -150]]) // prettier-ignore
  const world = open(
    [
      floor(),
      solid('room', room, { bounce: 0.9 }),
      pushed('crate', [-80, 80], box(-20, -20, 20, 20), { brake: 0.01 }),
      pushed('big crate', [80, 80], box(-30, -20, 30, 20), { brake: 0.01 }),
    ],
    LEVEL,
    6,
  )
  for (let i = 0; i < 6; i++) world.add(state([-100 + i * 40, -60 + (i % 2) * 50, R], [1.5 - i * 0.6, 1 - (i % 3), 0]))
  debugLines(world)
  const count = { 'between balls': 0, 'of a crate at the room': 0, 'of both crates': 0 }
  for (let k = 0; k < 6000; k++) {
    if (k % 100 === 0) for (const [i, id] of crates.entries()) world.push(id, [Math.cos(k + i * 3), Math.sin(k + i * 3), 0])
    if (k % 300 === 0) for (const { id } of world.balls) world.push(id, [Math.cos(k + id), Math.sin(k + id), 0])
    world.step()
    const now = promised(world, crates)
    const shown = now.length > 0 ? only(world, 'hit').slice(-now.length) : (debugLines(world, []), [])
    assert.deepEqual(shown.map(({ solid: id, ball }) => `${id} ${ball}`), now.map(([name]) => name)) // prettier-ignore
    for (const [i, { points }] of shown.entries()) near([...points], now[i]![1])
    count['between balls'] += world.ballHits.length
    for (const { solid: id, other } of world.pushedHits) {
      if (other === 'room') count['of a crate at the room']++
      if (id === 'big crate' && other === 'crate') count['of both crates']++
    }
    // Between two frames with a hit, all of it is noted: nothing more and nothing less.
    if (k === 0) assert.equal(only(world, 'hit').length, now.length)
  }
  for (const [what, many] of Object.entries(count)) assert.ok(many > 20, `only ${many} hits ${what}`)
})

test('a hit from before the first question keeps its line, also if the game has moved its ball since then', () => {
  const world = open([], STILL, 2)
  world.add(state([0, 0, 0], [4, 0, 0]))
  world.add(state([40, 10, 0]))
  while (world.ballHits.length === 0) world.step()
  const [[, line]] = promised(world, []) as [[string, number[]]]
  world.place(world.ballHits[0]!.ball, state([300, -200, 50]))
  const [hit, ...more] = only(world, 'hit') as [DebugItem]
  assert.deepEqual(more, [])
  near([...hit.points], line)
})

test('no hit is lost between two pictures, and each one goes after 0.25 s of the world', () => {
  const world = small()
  const play = new Play(world)
  debugLines(play)
  let [k, all] = [0, 0]
  for (let picture = 0; picture < 900; picture++) {
    const told: string[] = []
    play.go(picture % 4 ? 1 / 60 : 1 / 13, (step) => {
      if (k % 97 === 0) world.power('left', (k / 97) % 2 === 0)
      if (k % 131 === 0) world.power('right', (k / 131) % 2 === 0)
      k++
      step()
      for (const { solid: id, ball, place } of world.hits) told.push(`${id} ${ball} ${Math.fround(place[0])}`)
      for (const { ball, place } of world.ballHits) told.push(`undefined ${ball} ${Math.fround(place[0])}`)
    })
    const shown = only(play, 'hit').map(({ solid: id, ball, points }) => `${id} ${ball} ${points[0]}`)
    for (const one of told) assert.ok(shown.includes(one), `${one} is missing`)
    all += told.length
    for (const { id, y } of world.balls) if (y < 50) world.place(id, state([-150 + id * 40, 850, R], [0.5, 0, 0]))
  }
  assert.ok(all > 200, `only ${all} hits`)
  for (const { id } of world.balls) world.hold(id, true)
  steps(world, STEPS_PER_SECOND / 4 - 1)
  steps(world, 1)
  assert.deepEqual(only(play, 'hit'), [])
})

/** A hit on a post, and a ball that lies on the floor. */
function after(): { world: World; id: number } {
  const world = open([floor(), solid('post', post(60, 0, 10)), flipper('bat', -100, 0, 1)], SLOPE, 3)
  const id = world.add(state([20, 0, R], [2, 0, 0]))
  world.add(state([-100, 300, R]))
  debugLines(world)
  while (world.hits.length === 0) world.step()
  assert.equal(only(world, 'hit').length, 1)
  return { world, id }
}
const newPost = solid('post', post(60, 0, 20))

test('after a load, there is no hit from before, and the lines stand where the save has them', () => {
  const { world, id } = after()
  const saved = world.save()
  steps(world, 20)
  world.power('bat', true)
  steps(world, 5)
  world.load(saved)
  assert.deepEqual(only(world, 'hit', 'strained'), [])
  const { x, y, z } = world.ball(id)!
  near(
    [
      ...only(world, 'ball')
        .find(({ ball }) => ball === id)!
        .points.slice(0, 3),
    ],
    [x + R, y, z],
  )
  // And from then on, it notes again, also what no picture shows.
  world.place(id, state([20, 0, R], [2, 0, 0]))
  while (world.hits.length === 0) world.step()
  steps(world, 5)
  assert.equal(only(world, 'hit').length, 1)
})

test('what is removed or put again leaves nothing, and a new ball in the same place gets no hit of the old one', () => {
  const { world, id } = after()
  const old = only(world, 'still').find(({ solid: own }) => own === 'post')!
  world.remove('post')
  assert.ok(debugLines(world).every(({ solid: own }) => own !== 'post'))
  world.remove(id)
  assert.ok(debugLines(world).every(({ ball }) => ball !== id))

  const again = after()
  again.world.place(again.id, state([0, 200, R]))
  again.world.put(newPost)
  assert.deepEqual(only(again.world, 'hit'), [])
  const now = only(again.world, 'still').find(({ solid: own }) => own === 'post')!
  assert.notEqual(now, old)
  assert.ok(Math.max(...now.points.filter((_, i) => i % 3 === 0)) > 79.9)
  again.world.remove(again.id)
  const other = again.world.add(state([20, 0, R], [2, 0, 0]))
  assert.equal(only(again.world, 'ball').filter(({ ball }) => ball === other).length, 1)
  assert.deepEqual(only(again.world, 'hit'), [])
})

test('a ball that is taken out by a hit leaves with it, also if the first question comes after that', () => {
  const world = open([solid('post', post(60, 0, 10))], STILL, 2)
  const id = world.add(state([20, 0, R], [2, 0, 0]))
  while (world.hits.length === 0) world.step()
  world.remove(id)
  world.remove('post')
  assert.deepEqual(debugLines(world), [])
})

test('a switched solid keeps its lines and changes its kind, and a ball on it touches nothing', () => {
  const world = open([floor()], SLOPE)
  world.add(state([0, 0, R]))
  steps(world, 3)
  const [floorLines] = only(world, 'still')
  const points = floorLines!.points
  assert.equal(only(world, 'contact').length, 1)
  world.switch('floor', false)
  assert.deepEqual(only(world, 'contact', 'still'), [])
  assert.equal(only(world, 'off')[0], floorLines)
  assert.equal(floorLines!.points, points)
  world.switch('floor', true)
  assert.equal(only(world, 'still')[0], floorLines)
})

test('a ball that rolls has a contact in each step, also from one triangle to the next, and with each solid that it lies on', () => {
  // The floor has two triangles, and its diagonal is on the way. The mat starts at the height of the floor.
  const mat = solid('mat', { is: 'floor', outline: [[100, -80], [200, -80], [200, 80], [100, 80]], z: 0 }) // prettier-ignore
  const world = open([floor(), mat], [0, 0, -9.81])
  const id = world.add(state([-150, 20, R], [1, 0, 0]))
  steps(world, 5)
  let onBoth = 0
  for (let i = 0; i < 180; i++) {
    world.step()
    const { x } = world.ball(id)!
    const touched = only(world, 'contact').map((item) => item.solid)
    assert.ok(touched.includes('floor'), `no contact with the floor at x ${x}`)
    if (x < 101 || x > 199) continue
    onBoth++
    assert.ok(touched.includes('mat'), `no contact with the mat at x ${x}`)
  }
  assert.ok(onBoth > 25, `only ${onBoth} steps on both`)
})

test('a held ball touches nothing by itself, but what rests on it does', () => {
  const world = open([floor(), pushed('box', [300, 0], box(-20, -20, 20, 20))], SLOPE, 4)
  const [low, high, under, over] = [state([0, 0, R]), state([0, 2 * R, R]), state([300, -25 - R, R]), state([300, 25 + R, R])].map((one) => world.add(one)) // prettier-ignore
  world.hold(low!, true)
  world.hold(under!, true)
  steps(world, 200)
  const touches = only(world, 'contact').map(({ solid: own, ball }) => `${own} ${ball}`)
  // Without the held balls, the box and the other two would have gone down the slope.
  assert.ok(Math.abs(world.ball(high!)!.y - 2 * R) < 0.1 && Math.abs(world.where('box').at[1]) < 0.1)
  assert.deepEqual(touches.sort(), [`box ${under}`, `box ${over}`, `floor ${high}`, `floor ${over}`, `undefined ${high}`])
  world.remove(high!)
  world.remove(over!)
  world.remove('box')
  assert.deepEqual(only(world, 'contact'), [])
})

test('each hit is there once, whatever list of the world tells it', () => {
  const world = open([floor(), pushed('box', [0, 100], box(-20, -20, 20, 20))], STILL, 4)
  world.add(state([0, 0, 40], [0, 1, 0]))
  world.add(state([100, 0, 20], [0, 0, -1]))
  world.add(state([200, 0, 40], [1, 0, 0]))
  world.add(state([260, 0, 40], [-1, 0, 0]))
  debugLines(world)
  let told = 0
  for (let i = 0; i < 40; i++) {
    world.step()
    told += world.events.length
    assert.equal(world.crossings.length, 0)
    assert.equal(only(world, 'hit').length, told)
  }
  assert.ok(told >= 3, `only ${told} hits`)
})

test('another radius, another place, and a jump are there at once', () => {
  const arm = solid('arm', post(0, 0), { motion: { is: 'carried', at: [0, 0, 0] } })
  const world = open([arm], STILL)
  const id = world.add(state([100, 0, R]))
  const play = new Play(world)
  play.go(3.5 * STEP)
  debugLines(play)
  world.change(id, { radius: 9 })
  near([...only(play, 'ball')[0]!.points.slice(0, 2)], [109, 0])
  world.place(id, state([200, 50, R]))
  near([...only(play, 'ball')[0]!.points.slice(0, 2)], [209, 50])
  world.switch('arm', false)
  const before = [...only(play, 'off')[0]!.points.slice(0, 2)]
  world.jump('arm', { at: [40, 30], angle: 0 })
  near([...only(play, 'off')[0]!.points.slice(0, 2)], [before[0]! + 40, before[1]! + 30])
})

test('in 2D, everything says its layers, and a ball that changes its layer does it at once', () => {
  const flat = createWorld({ gravity: [0, -1] })
  const bar = (id: string, y: number, layer?: Solid2D['layer']): Solid2D => ({
    id, shapes: [{ is: 'wall', path: [[-100, y], [100, y]], thick: 10 }], bounce: 0, grip: 0.2, ...(layer !== undefined && { layer }),
  }) // prettier-ignore
  flat.put(bar('all', 0))
  flat.put(bar('one', 100, 1))
  flat.put(bar('two', 200, [-2, 3]))
  const id = flat.add({ at: [0, 5 + R], layer: 3 })
  steps(flat, 5)
  const layers = (): Record<string, DebugItem['layer']> =>
    Object.fromEntries(debugLines(flat).map(({ kind, solid: own, ball, layer }) => [`${kind} ${own ?? ball}`, layer]))
  const now = layers()
  assert.deepEqual([now['still all'], now['still one'], now['still two']], [undefined, 1, [-2, 3]])
  assert.deepEqual(
    [now[`ball ${id}`], now[`speed ${id}`], now['contact all']],
    [3, 3, 3],
    'a contact is on the layer of its ball',
  )
  flat.change(id, { layer: -2 })
  assert.deepEqual([layers()[`ball ${id}`], layers()[`speed ${id}`]], [-2, -2])
  // A solid on two layers is drawn once.
  const [two] = debugLines(flat, ['still']).filter(({ solid: own }) => own === 'two')
  const ends = new Set(Array.from({ length: two!.points.length / 4 }, (_, i) => [...two!.points.slice(4 * i, 4 * i + 4)].join()))
  assert.equal(ends.size, two!.points.length / 4)
})

test('inside of `decide` and `force`, it is refused with a sentence', () => {
  for (const from of ['world', 'play']) {
    const world = open([], STILL)
    const play = new Play(world)
    const ask = (): unknown => debugLines(from === 'world' ? world : play)
    world.put(solid('post', post(60, 0, 10), { decide: () => (ask(), 'bounce') }))
    world.add(state([20, 0, R], [2, 0, 0]))
    assert.throws(() => steps(world, 60), { code: 'change-in-step', message: /debugLines.*in the middle of a step/s })
  }
  const world = open([], STILL)
  world.add(state([0, 0, 0]))
  world.force = () => (debugLines(world), [0, 0, 0])
  assert.throws(() => world.step(), { code: 'change-in-step', message: /debugLines/ })
})

test('a world that nobody asks for a second keeps no notes, and a later question begins anew', () => {
  const world = small() as RunningWorld
  assert.equal(world['notes'], null)
  debugLines(world)
  playSmall(world, 0, STEPS_PER_SECOND, () => {})
  assert.ok(world['notes'], 'still there for a slow page')
  world.step()
  assert.equal(world['notes'], null, 'out of the door')
  playSmall(world, 0, 100, () => assert.equal(world['notes'], null))
  debugLines(world)
  assert.ok(world['notes'])
  for (let i = 0; i < 5; i++) {
    playSmall(world, 0, STEPS_PER_SECOND / 2, () => {})
    debugLines(world)
  }
  assert.ok(world['notes'], 'as long as somebody asks')
})

test('the same lists come again, and only `put` makes still lines anew, and only for its solid', () => {
  const world = small()
  const play = new Play(world)
  const stills = (from: World | Play): Map<string, [DebugItem, Float32Array]> =>
    new Map(debugLines(from).filter(({ moves }) => !moves).map((one) => [`${one.kind} ${one.solid}`, [one, one.points]])) // prettier-ignore
  const first = stills(play)
  assert.ok(first.size > 8 && first.has('axis left'))
  const isSame = (now: Map<string, [DebugItem, Float32Array]>, but?: string): void => {
    for (const [name, [lines, points]] of first) {
      if (name === but) continue
      assert.equal(now.get(name)?.[0], lines, name)
      assert.equal(now.get(name)?.[1], points, name)
    }
  }
  const list = debugLines(play)
  const moving = list.filter(({ kind }) => ['moving', 'ball'].includes(kind)).map((one) => [one, one.points])
  play.go(0.5)
  assert.equal(debugLines(play), list)
  assert.deepEqual(debugLines(play).filter(({ kind }) => ['moving', 'ball'].includes(kind)).map((one) => [one, one.points]).every(([one, points], i) => one === moving[i]![0] && points === moving[i]![1]), true) // prettier-ignore
  const saved = world.save()
  play.go(0.3)
  world.load(saved)
  isSame(stills(play))
  isSame(stills(new Play(world)))
  isSame(stills(world))
  const bumper = solid('bumper', post(0, 600, 25))
  world.put(bumper)
  isSame(stills(play), 'still bumper')
  assert.notEqual(stills(play).get('still bumper')![0], first.get('still bumper')![0])
  world.remove('light')
  first.delete('sensor light')
  isSame(stills(new Play(world)), 'still bumper')
})
