// A solid with a `kick` does what the same `decide` does, to the last bit, and it is plain data.
import assert from 'node:assert/strict'
import test from 'node:test'
import { type Kick, limits, type Solid } from '../src/index.ts'
import { ballOf, dice, floor, near, open, post, R, run, SLOPE, solid, state, STILL, wall } from './support.ts'
import { box, pushed } from './pushed-shapes.ts'

const room = solid('room', wall([...box(-200, -200, 200, 200), [-200, -200]]), { bounce: 0.8 })

/** Bumpers, a kicker on which balls may lie, one that turns, and one that balls push, all with this rule. */
const table = (rule: Pick<Solid, 'kick' | 'decide'>): Solid[] => [
  floor(),
  room,
  solid('one', post(-80, 60, 25), rule),
  solid('two', post(80, 60, 25), rule),
  solid('low', wall([[-150, -150], [150, -150]]), rule), // prettier-ignore
  solid('arm', wall([[-30, -60], [30, -60]]), { ...rule, motion: { is: 'turn', at: [0, -60, 0] } }), // prettier-ignore
  pushed('crate', [0, 150], box(-20, -15, 20, 15), { within: box(-190, -190, 190, 190), more: rule }),
]

/** All that a game sees in two seconds. */
function play(solids: readonly Solid[]): { seen: string; kicks: number } {
  const physics = open(solids, SLOPE, 4)
  const d = dice(7)
  for (const [x, y] of [[-150, 0], [0, 60], [150, 0], [0, -130]] as const) physics.add(state([x, y, R], [d.between(-4, 4), d.between(-4, 4), 0])) // prettier-ignore
  const seen: unknown[] = []
  let kicks = 0
  for (let step = 0; step < 480; step++) {
    physics.aim('arm', physics.moved('arm') + 1)
    physics.step()
    seen.push(physics.balls, physics.hits, physics.pushedHits, physics.where('crate'))
    kicks += physics.hits.filter(({ solid: id }) => ['one', 'two', 'low', 'arm', 'crate'].includes(id)).length
  }
  return { seen: JSON.stringify(seen), kicks }
}

test('a kick gives the same bits as the `decide` that answers its speed, also after JSON and structuredClone', () => {
  const rules: [kick: Kick, speed: number, above: number][] = [
    [1.6, 1.6, limits.restSpeed],
    [{ speed: 1.6 }, 1.6, limits.restSpeed],
    [{ speed: 1.6, above: 0.4 }, 1.6, 0.4],
    [{ speed: 2, above: limits.restSpeed }, 2, limits.restSpeed],
    [0, 0, limits.restSpeed],
  ]
  for (const [kick, out, above] of rules) {
    const kicks = play(table({ kick }))
    assert.ok(kicks.kicks > 10, `${kicks.kicks} hits`)
    assert.equal(kicks.seen, play(table({ decide: ({ speed }) => (speed > above ? out : 'bounce') })).seen, JSON.stringify(kick))
    assert.equal(kicks.seen, play(structuredClone(table({ kick }))).seen)
    assert.equal(kicks.seen, play(JSON.parse(JSON.stringify(table({ kick }))) as Solid[]).seen)
    assert.equal(kicks.seen, play(open(table({ kick })).solids as Solid[]).seen, 'and as `solids` gives them back')
  }
})

test('only a hit faster than `above` is kicked, and a ball that lies there is not', () => {
  for (const [speed, kick, out] of [
    [0.1, 1.6, 1.6],
    [0.04, 1.6, 0],
    [0.14, { speed: 1.6, above: 0.15 }, 0.07],
    [0.16, { speed: 1.6, above: 0.15 }, 1.6],
    // Not faster, so it is not kicked.
    [0.15, { speed: 1.6, above: 0.15 }, 0.075],
  ] as [number, Kick, number][]) {
    // prettier-ignore
    const physics = open([solid('kicker', wall([[-50, 0], [50, 0]]), { kick })], STILL) // prettier-ignore
    physics.add(state([0, 5 + R + 0.1, 20], [0, -speed, 0]))
    const hits = run(physics, 4)
    assert.ok(near(ballOf(physics).vy, out, 1e-9), `${speed} m/s: ${ballOf(physics).vy}`)
    assert.equal(hits.length, speed > limits.restSpeed ? 1 : 0)
  }
  const physics = open([floor(), solid('kicker', wall([[-50, 0], [50, 0]]), { kick: 1.6 })], SLOPE) // prettier-ignore
  physics.add(state([0, 5 + R, R]))
  assert.equal(run(physics, 60).length, 0)
  assert.ok(near(ballOf(physics).y, 5 + R, 0.01))
})

test('a kick cannot treat the speed gained by resting under gravity as an impact', () => {
  // At 240 steps per second even a stationary ball can gain 9.81 / 240 m/s before contact.
  for (const above of [0, 9.81 / 240, 0.049999]) {
    assert.throws(() => open(table({ kick: { speed: 2, above } })), /above.*[\s\S]*0\.05/)
  }
})
