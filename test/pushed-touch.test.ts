// What a pushed solid says about its touches, what a game may answer to a ball that hits one, and what a saved game keeps of it.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Hit, World, Solid, XY } from '../src/index.ts'
import { box, LEVEL, pushed, randomOutline } from './pushed-shapes.ts'
import { isSqueezed } from '../src/solver/push-limit.ts'
import { RunningWorld } from '../src/world/running-world.ts'
import { ballOf, crossed, dice, flipper, near, open, post, R, run, SLOPE, solid, state, STILL, wall } from './support.ts'
import { WatchPushed } from './watch-pushed.ts'

const square = box(-20, -20, 20, 20)
const heard = (physics: World, steps: number, before?: (step: number) => void): string[] => {
  const seen: string[] = []
  for (let i = 0; i < steps; i++) {
    before?.(i)
    physics.step()
    seen.push(...physics.pushedHits.map(({ solid, other, otherTag }) => `${i} ${solid} ${other} ${otherTag}`))
  }
  return seen
}

test('what lies at something is no touch, also when a force presses it there', () => {
  const physics = open(
    [
      solid('wall', wall([[45, -200], [45, 200]]), { bounce: 0 }), // prettier-ignore
      pushed('it', [0, 0], square, { brake: 0.1 }),
    ],
    LEVEL,
  )
  const lean = (): void => physics.pull('it', [5, 0, 0])
  assert.equal(heard(physics, 60, lean).filter((touch) => touch.includes(' it wall')).length, 1, 'only the first arrival')
  assert.deepEqual(heard(physics, 480, lean), [])
  assert.ok(near(physics.where('it').at[0], 15, 0.001))
  physics.push('it', [-1, 0, 0])
  assert.deepEqual(heard(physics, 30), [], 'and it can leave')
  assert.ok(physics.where('it').at[0] < -50)
})

test('its last touch is told once, also if it is removed after that step', () => {
  for (const others of [[], [pushed('other', [0, 200], square)]]) {
    const physics = open([solid('wall', wall([[45, -50], [45, 50]])), pushed('it', [0, 0], square), ...others], LEVEL) // prettier-ignore
    physics.push('it', [2, 0, 0])
    while (physics.pushedHits.length === 0) physics.step()
    physics.remove('it')
    assert.deepEqual(heard(physics, 3), [], `with ${others.length} others`)
  }
})

test('of two carried solids that squeeze it, it hears each only once, and it says that it is squeezed', () => {
  const jaw = (id: string, x: number): Solid =>
    solid(id, wall([[x, -50], [x, 50]]), { motion: { is: 'slide', along: [1, 0, 0] }, tag: id }) // prettier-ignore
  const solids = [jaw('left', -60), jaw('right', 60), pushed('it', [0, 0], square)]
  const physics = open(solids)
  const watch = new WatchPushed(physics, solids)
  const seen: string[] = []
  let squeezed = 0
  for (let k = 0; k < 480; k++) {
    physics.aim('left', physics.moved('left') + 0.4)
    physics.aim('right', physics.moved('right') - 0.4)
    assert.equal(watch.step(), undefined, `step ${k}`)
    seen.push(...physics.pushedHits.filter(({ solid }) => solid === 'it').map(({ other }) => other))
    if (physics.blocked('it')) squeezed++
  }
  assert.ok(squeezed > 0)
  assert.ok(seen.length <= 6 && seen.includes('left') && seen.includes('right'), seen.join())
  assert.deepEqual(physics.where('it').velocity.map(Math.abs), [0, 0])
})

test('a ball that hits it may pass, bounce with a speed that the game says, or be caught later by the solid behind', () => {
  const hits: Hit[] = []
  let answer: 'pass' | 'bounce' | number = 'pass'
  const decide = (hit: Hit): typeof answer => (hits.push(hit), answer)
  const physics = open([pushed('it', [0, 0], square, { mass: 2, more: { decide } })])
  const id = physics.add(state([-60, 0, 20], [3, 0, 0]))
  const passed = crossed(physics, 24)
  assert.equal(hits.length, 1)
  assert.deepEqual([passed.length, passed[0]!.what, hits[0]!.solid], [1, 'pass', 'it'])
  assert.ok(near(ballOf(physics).vx, 3, 1e-12) && physics.where('it').velocity[0] === 0, 'nobody felt it')
  assert.ok(ballOf(physics).x > 0)
  run(physics, 24)
  assert.ok(ballOf(physics).x > 25 + R)
  answer = 'bounce'
  physics.place(id, state([-60, 0, 20], [3, 0, 0]))
  run(physics, 12)
  assert.ok(ballOf(physics).vx < 0.01 && physics.where('it').velocity[0] > 0, 'now it is there again')
  answer = 4
  physics.place(id, state([physics.where('it').at[0] + 60, 0, 20], [-1, 0, 0]))
  run(physics, 24)
  const [ball, it] = [ballOf(physics).vx, physics.where('it').velocity[0]] as const
  assert.ok(near(ball - it, 4, 1e-9) && it < 0, 'the two part with this speed')
})

test('a ball hears a hit of a pushed solid like one of a wall', () => {
  const physics = open([pushed('it', [0, 0], square, { mass: 2 })])
  physics.add(state([-60, 0, 20], STILL))
  physics.push('it', [-2, 0, 0])
  const [hit] = run(physics, 12)
  assert.ok(hit && hit.solid === 'it' && near(hit.speed, 2, 1e-9))
  assert.deepEqual(physics.pushedHits, [], 'touches are only for solids')
})

/** Six pushed solids, two bats, an arm, and balls: everything that a saved game must know. */
function busy(seed: number): { readonly physics: World; readonly ids: readonly string[] } {
  const d = dice(seed)
  const within = box(-245, -245, 245, 245)
  const fixed = [
    solid('room', wall([...box(-250, -250, 250, 250), [-250, -250]], 5, 0, 200), { tag: 'wall' }),
    solid('round', { is: 'arc', at: [-150, 150], radius: 95, start: 90, sweep: 90, thick: 10, bottom: 0, top: 40 }),
    flipper('left', -100, -150, 1),
    flipper('right', 100, -150, -1),
    solid('arm', wall([[-50, 0], [50, 0]], 4), { motion: { is: 'turn', at: [0, 0, 0] } }), // prettier-ignore
    solid('gate', post(-100, 60, 20), { decide: () => 'pass' }),
  ]
  const places: readonly XY[] = [[-180, -60], [-180, 60], [0, 150], [150, 150], [150, 0], [0, -80]] // prettier-ignore
  const shapes = places.map((at, i) => {
    const { corners, r } = randomOutline(d)
    const small = corners.map(([x, y]): XY => [x * 0.8, y * 0.8])
    const more = { bounce: d.next(), grip: 0.2, tag: 'enemy' }
    return pushed(`p${i}`, at, small, { r: Math.min(r, 25), mass: d.between(0.2, 5), brake: 0.03, within, more })
  })
  const physics = open([...fixed, ...shapes], SLOPE, 3)
  for (const x of [-60, 60]) physics.add(state([x, 70, R], [d.between(-3, 3), 3, 0]))
  return { physics, ids: shapes.map(({ id }) => id) }
}

/** Presses, pushes, and pulls that depend only on the step. */
function act({ physics, ids }: Awaited<ReturnType<typeof busy>>, k: number): void {
  if (k % 40 === 0) physics.power('left', k % 80 === 0)
  if (k % 30 === 0) physics.power('right', k % 60 === 0)
  physics.aim('arm', physics.moved('arm') + 1.5)
  if (k % 50 === 0) physics.push(ids[(k / 50) % ids.length]!, [2, (k % 7) - 3, 0])
  physics.pull(ids[Math.floor(k / 90) % ids.length]!, [(k % 90) / 15 - 3, 3, 0])
  if (k === 200) physics.switch('p2', false)
  if (k === 320) physics.switch('p2', true)
}

test('a saved game with pushed solids goes on with the same bits, at any step', () => {
  for (let seed = 0; seed < 3; seed++) {
    const one = busy(seed)
    const saves: unknown[] = []
    const tail: string[] = []
    const look = ({ physics, ids }: typeof one): string =>
      JSON.stringify([physics.balls, ids.map((id) => physics.where(id)), physics.hits, physics.pushedHits])
    for (let k = 0; k < 600; k++) {
      if (k % 75 === 10) saves.push([k, JSON.parse(JSON.stringify(one.physics.save()))])
      act(one, k)
      one.physics.step()
      tail.push(look(one))
    }
    for (const [from, saved] of saves as [number, ReturnType<World['save']>][]) {
      const two = busy(seed)
      two.physics.load(saved)
      for (let k = from; k < Math.min(600, from + 200); k++) {
        act(two, k)
        two.physics.step()
        assert.equal(look(two), tail[k], `seed ${seed}, saved before step ${from}, other in step ${k}`)
      }
    }
  }
})

test('a ball that a force holds at a pushed solid lies still, also with a lively bounce', () => {
  for (const bounce of [0.2, 0.65, 0.95])
    for (const pull of [13, 40, 400]) {
      const it = pushed('it', [0, 0], [[0, 0]], { r: 25, to: 60, mass: 10, more: { bounce } })
      const physics = open([solid('wall', wall([[-100, -30], [100, -30]], 5, 0, 60), { bounce: 0 }), it]) // prettier-ignore
      physics.add(state([0, 25 + R, 20]))
      physics.force = () => [0, -pull, 0]
      const heard = run(physics, 240)
      assert.equal(heard.length, 0, `bounce ${bounce}, ${pull} m/s²: ${heard.length} hits`)
      assert.ok(near(ballOf(physics).y, 25 + R, 0.01), `it trembles by ${ballOf(physics).y - 25 - R} mm`)
    }
})

test('a saved game finds each pushed solid again, also if a ball or another table put it in another place', () => {
  const walls = solid('box', wall([[-200, -200], [200, -200], [200, 200], [-200, 200], [-200, -200]]), { bounce: 0.8 }) // prettier-ignore
  const two = [pushed('a', [-60, 0], square), pushed('b', [60, 0], [[0, 0]], { r: 25, mass: 3 })]
  const one = open([walls], LEVEL, 40)
  for (let i = 0; i < 3; i++) one.add(state([i * 50 - 50, -120, R], [1, 2 + i, 0]))
  for (const it of two) one.put(it)
  run(one, 100)
  one.remove(one.balls[1]!.id)
  one.pull('b', [3, 0, 0])
  const other = open([walls, ...two], LEVEL, 40)
  other.load(JSON.parse(JSON.stringify(one.save())))
  for (const physics of [one, other]) {
    physics.add(state([-150, 150, R], [3, -2, 0]))
    run(physics, 300)
  }
  assert.deepEqual(other.balls, one.balls)
  for (const id of ['a', 'b']) assert.deepEqual(other.where(id), one.where(id))
})

test('a wall that brakes rolling balls does nothing to a pushed solid in its corner', () => {
  const where = (brake: number): unknown => {
    const corner = solid('corner', wall([[45, 200], [45, -45], [-200, -45]]), { brake }) // prettier-ignore
    const physics = open([corner, pushed('it', [0, 0], square)])
    for (let k = 0; k < 240; k++) {
      physics.pull('it', [2.5, -4.3, 0])
      physics.step()
    }
    return physics.where('it')
  }
  assert.deepEqual(where(0.1), where(0))
})

test('a pushed solid is squeezed by a stopped part only while it is there, and it counts from its side, not from its ends', () => {
  const bar = solid('bar', wall([[-50, 30], [50, 30]], 5, 0, 40), { motion: { is: 'carried', at: [0, 30, 0] } }) // prettier-ignore
  const physics = open([bar, pushed('it', [0, 0], [[-40, 0], [40, 0]], { r: 5 })]) // prettier-ignore
  if (!(physics instanceof RunningWorld)) throw new Error('This is no world of this engine.')
  const world = physics['solver']
  const body = world.balls.find(({ outline }) => outline)!
  world.movers[0]!.slowed = 0.05
  body.squeezedBy = 0
  assert.equal(isSqueezed(world, body), false, 'its side is 20 mm away')
  body.y = 0.01999
  assert.equal(isSqueezed(world, body), true)
  world.movers[0]!.slowed = 1
  assert.equal(isSqueezed(world, body), false, 'the part has its full speed again')
})
