// `world.events`: everything that a step tells, in one list by time, with a word for its kind.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type World, type World2D } from '../src/index.ts'
import { pieceWith, read } from './guide.ts'
import { dice, STEP } from './support.ts'

type Seen = { readonly what: string; readonly after: number }
/** The four lists, each in the place that it has for equal times. */
const listsOf = (world: World | World2D): readonly (readonly Seen[])[] => [world.hits, world.crossings, world.ballHits, world.pushedHits] // prettier-ignore

/** A small room with everything that tells something, in both kinds of world. */
function room(is2D: boolean): World {
  const world = (is2D ? createWorld({ gravity: [0, -3] }) : createWorld({ gravity: [0, -3, 0] })) as World
  const at = (x: number, y: number): never => (is2D ? [x, y] : [x, y, 0]) as never
  const high = is2D ? {} : { bottom: -40, top: 40 }
  const wall = (...path: [number, number][]): object => ({ is: 'wall', path, thick: 10, ...high })
  const put = (id: string, shape: object, more: object = {}): void => world.put({ id, shapes: [shape], bounce: 0.9, grip: 0.1, ...more } as never) // prettier-ignore
  put('walls', wall([-150, -150], [150, -150], [150, 150], [-150, 150], [-150, -150]))
  put('bumper', wall([60, -60]), { kick: 3 })
  put('gate', wall([-150, 40], [150, 40]), { decide: () => 'pass' })
  world.put({ id: 'eye', shapes: [wall([-100, -40], [100, -40])], sensor: true } as never)
  const corners = [[-20, -120], [20, -120], [20, -80], [-20, -80]] // prettier-ignore
  const within = [[-140, -140], [140, -140], [140, 140], [-140, 140]] // prettier-ignore
  put('crate', { is: 'block', corners, round: 2, ...(is2D ? {} : { top: 40 }) }, { motion: { is: 'pushed', at: at(0, -100), mass: 1, within, ...(is2D ? {} : { brake: 0.05 }) } }) // prettier-ignore
  const d = dice(2)
  for (let i = 0; i < 8; i++) world.add({ at: at(-120 + 32 * i, 90 + 20 * (i % 2)), velocity: at(d.between(-6, 6), d.between(-9, 0)) }) // prettier-ignore
  return world
}

for (const is2D of [false, true])
  test(`all four lists in one, by time, and at the same moment hits, crossings, ballHits, pushedHits, in ${is2D ? '2D' : '3D'}`, () => {
    const world = room(is2D)
    const met = new Set<string>()
    let equal = 0
    for (let step = 0; step < 960; step++) {
      if (step % 60 === 0) world.push('crate', (is2D ? [1, 1] : [1, 1, 0]) as never)
      world.step()
      const { events } = world
      assert.deepEqual(events, listsOf(world).flatMap((list) => [...list]).sort((a, b) => a.after - b.after)) // prettier-ignore
      assert.equal(world.events, events, 'the same list until the next step')
      const [hits, crossings, ballHits, pushedHits] = listsOf(world) as [Seen[], Seen[], Seen[], Seen[]]
      assert.ok(hits.every(({ what }) => what === 'hit') && ballHits.every(({ what }) => what === 'ballHit'))
      assert.ok(crossings.every(({ what }) => ['enter', 'leave', 'pass'].includes(what)) && pushedHits.every(({ what }) => what === 'pushedHit')) // prettier-ignore
      for (const [i, { what, after }] of events.entries()) {
        met.add(what)
        if (after === events[i - 1]?.after) equal++
      }
    }
    assert.deepEqual([...met].sort(), ['ballHit', 'enter', 'hit', 'leave', 'pass', 'pushedHit'])
    assert.ok(equal > 0, 'some came at the same moment')
    const saved = world.save()
    while (world.events.length === 0) world.step()
    world.load(saved)
    assert.deepEqual(world.events, [], 'a save holds no events')
  })

test('`decide` hears the same kind of hit, and sees the events of the last step', () => {
  const world = createWorld({ gravity: [0, 0, 0] })
  const heard: unknown[] = []
  world.put({ id: 'post', shapes: [{ is: 'wall', path: [[0, 0]], thick: 10, top: 40 }], bounce: 0.5, grip: 0, decide: (hit) => (heard.push(hit.what, world.events.length), 'pass') }) // prettier-ignore
  world.add({ at: [0, 20, 20], velocity: [0, -5, 0] })
  world.step()
  assert.deepEqual(heard, ['hit', 0])
  assert.deepEqual(world.events.map(({ what }) => what), ['pass']) // prettier-ignore
})

test('in the guide, a ball that a hole took counts nothing after that, and everything before it', async () => {
  const code = `const world = createWorld({ gravity: [0, 0, 0] })
    let points = 0
    ${pieceWith('world.events')}
    export const reached = () => points`
  const { world, reached, lookAtStep } = await read<{ world: World; reached: () => number; lookAtStep: () => void }>(code, 'world', 'lookAtStep') // prettier-ignore
  const post = (id: string, y: number): void => world.put({ id, shapes: [{ is: 'wall', path: [[0, y]], thick: 10, top: 40 }], bounce: 1, grip: 0 }) // prettier-ignore
  world.put({ id: 'hole', shapes: [{ is: 'wall', path: [[0, 0]], thick: 20, top: 40 }], sensor: true })
  post('low', -25)
  post('high', 40)
  // Into the hole, and against the post behind it, all in one step.
  const ball = world.add({ at: [0, 16, 20], velocity: [0, -12, 0] })
  world.step()
  assert.deepEqual(world.events.slice(0, 2).map(({ what }) => what), ['enter', 'hit']) // prettier-ignore
  assert.ok(world.events[1]!.after < STEP)
  lookAtStep()
  assert.deepEqual([reached(), world.ball(ball)], [0, null])
  // Against the post first, and then into the hole.
  world.add({ at: [0, 14, 20], velocity: [0, 12, 0] })
  world.step()
  assert.deepEqual(world.events.slice(0, 2).map(({ what }) => what), ['hit', 'enter']) // prettier-ignore
  lookAtStep()
  assert.equal(reached(), 10)
})
