// The comparison between browsers must see the smallest fault, or its green would mean nothing. `npm run test:browsers` plays the scenes.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import * as page from './plain-equal.ts'
import { differencesIn, together } from './same-bits.ts'
import { listen, mark, playOne, SCENES } from './same-scenes.ts'
import { floor, open, post, R, solid } from './support.ts'

test('one bit, a sign, a name, or another order gives another mark', () => {
  const same = { at: [1, 0], what: 'hit', ball: 1, other: null }
  const others = [
    { ...same, at: [1 + Number.EPSILON, 0] },
    { ...same, at: [-1, 0] },
    { ...same, at: [1, -0] },
    { ...same, at: [-1, -0] },
    { ...same, at: [0, 1] },
    { ...same, at: [1, 0, 0] },
    { ...same, what: 'hits' },
    { ...same, other: 0 },
    { ...same, other: undefined },
    { at: [1, 0], what: 'hit', other: 1, ball: null },
  ]
  const marks = [same, ...others].map((one) => mark(0, one))
  assert.equal(new Set(marks).size, marks.length)
  assert.equal(mark(0, structuredClone(same)), marks[0])
  assert.equal(new Set([[{}, 1], [1, {}], [[], 1], [{ a: {} }, 1], [{ a: { a: 1 } }], [0, []], [[], 0], ['a', 'bc'], ['ab', 'c']].map((one) => mark(0, one))).size, 9) // prettier-ignore
  // An object with the names of a list is no list.
  for (const other of [...others, structuredClone(same), { ...same, at: { 0: 1, 1: 0 } }])
    assert.equal(page.isDeepStrictEqual(same, other), isDeepStrictEqual(same, other))
})

test('a scene that differs is named with its first step, and nothing is left out', () => {
  const right = { table: { marks: [1, 2, 3] }, pile: { marks: [4, 5] } }
  const compared = (other: object): string[] => differencesIn({ Node: right, Firefox: { ...right, ...other } })
  assert.deepEqual(compared({}), [])
  assert.deepEqual(compared({ pile: { marks: [4, 6] } }), ['Firefox: "pile" is not as in Node from step 1 on.'])
  assert.deepEqual(compared({ pile: { marks: [0, 5] } }), ['Firefox: "pile" is not as in Node before its first step.'])
  assert.deepEqual(compared({ table: { marks: [1, 2] } }), ['Firefox: "table" is not as in Node from step 2 on.'])
  assert.deepEqual(compared({ table: { marks: [1, 2, 3, 4] } }), ['Firefox: "table" is not as in Node from step 3 on.'])
  assert.deepEqual(compared({ table: undefined }), ['Firefox did not play "table".'])
  assert.deepEqual(compared({ new: { marks: [] } }), ['Node did not play "new".'])
  assert.match(compared({ table: { marks: [1], error: 'lost' } })[0]!, /from step 1 on\. It ended with lost$/)
  // The same error everywhere is a broken scene, and no success.
  const broken = { table: { marks: [1], error: 'lost' } }
  assert.deepEqual(differencesIn({ Node: broken, Firefox: broken }), ['Node: "table" ended with an error: lost'])
  const empty = { table: { marks: [1] } }
  assert.deepEqual(differencesIn({ Node: empty, Firefox: empty }), ['Node: "table" has no step.'])
  assert.deepEqual(together([{ Node: right }, { Firefox: broken }]), { Node: right, Firefox: broken })
  assert.throws(() => together([{ Node: right }, { Node: broken }]), /Two files have "Node"/)
  assert.deepEqual(differencesIn({ Node: right }), ['There is nothing to compare.'])
  assert.deepEqual(differencesIn({ Node: {}, Firefox: {} }), ['There is nothing to compare.'])
})

test('a scene hears what a rule is asked, and what a call answers', () => {
  const marksOf = (vx: number, x = 200, wrong = {}): readonly number[] =>
    playOne((look) => {
      const world = listen(open([floor(), solid('post', post(0, 0, 10), { decide: () => 'pass' })]))
      world.add({ at: [-60, 0, R], velocity: [vx, 0, 0] })
      for (let step = 0; step < 24; step++) world.step()
      world.isFree([x, 0, R], R)
      assert.throws(() => world.add({ at: [0, 0, R], ...wrong }))
      look()
    }).marks
  assert.deepEqual(marksOf(1), marksOf(1))
  assert.notDeepEqual(marksOf(1), marksOf(1 + Number.EPSILON), 'the rule was asked with another speed')
  assert.notDeepEqual(marksOf(1), marksOf(1, 0), 'the place is not free')
  assert.notDeepEqual(marksOf(1), marksOf(1, 200, { mass: -1 }), 'the call is refused with another code')
})

test('each step of a scene gives another mark', () => {
  const marks: number[] = []
  SCENES['rare things']!((...seen) => marks.push(mark(0, seen)))
  assert.ok(marks.length > 500)
  assert.equal(new Set(marks).size, marks.length)
})
