// "A ball never goes through a wall" holds only if each line that moves a ball or a solid looks at what is in the way. Here is the list of all these lines, with what guards each of them. A new one fails, until somebody
// has thought about it: crowds came with such a line, and two of them went through each other.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { codeOf, sources, type SourceFile } from './files.ts'

/** Where a ball is, and where a solid is: the angle or the way of a mover, and the point that it turns around. */
const PLACE = 'x|y|z|ox|oy|oz|position'
/** Points and directions that only one calculation needs. All other names count as a ball or a mover. */
const SCRATCH = new Set(
  'along bar corner flight from goAlong lever line meeting middle near nearest place point real seen seenSpeed side slip tight touchSpeed twist'.split(' '), // prettier-ignore
)

/** Each writer of a file, and how many places it writes: `ball.x = ...` counts 1, and `Object.assign(ball, { x, y })` counts 2. */
function movesIn({ text }: SourceFile): Record<string, number> {
  const found: Record<string, number> = {}
  const add = (who: string, count = 1): void => {
    if (count > 0 && !SCRATCH.has(who)) found[who] = (found[who] ?? 0) + count
  }
  const code = codeOf(text)
  for (const [, who] of code.matchAll(
    new RegExp(String.raw`(\w+)(?:\[[^\]]*\])*!?\.(?:${PLACE})\s*(?:[-+*/]|\*\*|&&|\|\||\?\?)?=(?![=>])`, 'g'),
  ))
    add(who!)
  for (const [, who, fields] of code.matchAll(/Object\.assign\(\s*([^,{]+?),\s*[^{;]*\{([^}]*)\}/g))
    add(who!, [...fields!.matchAll(new RegExp(String.raw`(?:^|,)\s*(?:${PLACE})\s*(?=[,:]|$)`, 'g'))].length)
  // By its name, such as `to[field]`: it can be any field.
  for (const [, who] of code.matchAll(/(\w+)!?\[(?:field|name|key)\]\s*[-+*/]?=(?![=>])/g)) add(`${who} by name`)
  return found
}

/** For each file: who is moved, how many places are written, and why that brings nothing into a wall. */
const GUARDED: Record<string, readonly (readonly [who: string, writes: number, guard: string])[]> = {
  // In a step.
  'solver/step.ts': [
    ['ball', 6, 'It flies only up to the next event, which findNextEvent() takes as the first hit of all.'],
    ['mover', 2, 'Takes away what it is behind its stop.'],
  ],
  'solver/moving.ts': [['mover', 6, 'The same way up to the next event.']],
  'solver/motor.ts': [['mover', 1, 'The event is its stop, so it is there up to a rounding.']],
  'solver/settle.ts': [
    [
      'ball',
      5,
      'Half of an overlap, at most 1 mm, and only as far as a search finds room. Tangents of solids that move are not searched.',
    ],
  ],
  'solver/joint-prepare.ts': [
    ['shape', 2, 'Only pushed solids, out of what they are in, at most 0.2 mm. No look at a third one.'],
    ['other', 2, 'The same for the other one of two.'],
  ],
  'solver/crowd-solve.ts': [
    [
      'ball',
      9,
      '3 part members, where the walls beside them push last. 6 stand in for a hit in the middle of a small step, and go back.',
    ],
  ],
  // Only to ask something. All go back.
  'solver/ask-game.ts': [['mover', 6, 'Looks ahead how far a ball is away then, and goes back.']],
  'solver/push-limit.ts': [['mover', 3, 'Goes back after a look at a thousandth of a step.']],
  'solver/shape-touch.ts': [['ball', 6, 'A pushed solid stands in for its corner, and goes back.']],
  'world/ahead.ts': [
    ['ball', 9, 'No ball of the world: the answer to `ahead`.'],
    ['new Ball()', 3, 'The same for one place.'],
  ],
  // By the game, between two steps.
  'solver/contacts.ts': [
    ['ball', 3, 'To another layer: the caller asks for room there. 1 only looks, and goes back.'],
    ['one by name', 1, 'The direction of a contact, and no place.'],
  ],
  'world/balls.ts': [['ball', 6, 'add, place, and change: checkFree() looks at the new place, and nothing on the way counts.']],
  'world/pushed.ts': [
    ['new Ball()', 3, 'A new solid: put() looks if a ball is there.'],
    ['placed.body!', 2, 'jump: only while it is switched off, and switch() looks if a ball is there.'],
  ],
  'world/running-world.ts': [['mover', 3, 'jump: only while it is switched off, and switch() looks if a ball is there.']],
  'world/movement.ts': [['mover', 4, 'A new solid: put() looks if a ball is there.']],
  'world/shapes.ts': [['part', 3, 'A new solid, the same.']],
  // From a save.
  'solver/save.ts': [['to by name', 1, 'All as it was in a world with the same solids.']],
  'world/saved.ts': [
    ['fresh', 3, 'New motion keeps the destination position and center. The trial checks changed solids against ball centers and pushed bodies.'],
    ['mover', 4, 'Matching motion reverses direction if needed, takes the new pivot unless carried, and clamps to the stops. The same trial checks the result.'],
    ['new Ball()', 3, 'The pushed body takes x and y from its pose and z from its new outline. The trial checks the changed solids for overlap and the body against its bounds.'],
  ],
}

test('each line that moves a ball or a solid is on the list, with what keeps it out of the walls', () => {
  const files = sources().filter(({ name }) => /^src\/((base|solver|world)\/|(crowds|index|play)\.ts)/.test(name))
  assert.ok(files.length > 50, 'the files were found')
  const found = files.map((file) => [file.name.slice('src/'.length), movesIn(file)] as const)
  const listed = Object.entries(GUARDED).map(([name, rows]) => [
    name,
    Object.fromEntries(rows.map(([who, writes]) => [who, writes])),
  ])
  assert.deepEqual(
    Object.fromEntries(found.filter(([, moves]) => Object.keys(moves).length > 0)),
    Object.fromEntries(listed),
    'Fix: find out what keeps the ball out of the walls there, also if it is moved together with others. Then write it into the list.',
  )
})

test('the search finds planted moves, but no looks and no scratch', () => {
  for (const [text, moves] of [
    ['ball.x = 1', { ball: 1 }],
    ['ball.x = ball.y = 0', { ball: 2 }],
    ['world.balls[id]!.z += way', { balls: 1 }],
    ['one.ball.y -= 2', { ball: 1 }],
    ['mover.position *= -1', { mover: 1 }],
    ['Object.assign(ball, { x, y: 1, vx })', { ball: 2 }],
    ['ball[field] = 1', { 'ball by name': 1 }],
    ['if (ball.x === 1 || ball.y >= 2) lever.x = ball.x', {}],
    ['// ball.x = 1', {}],
    ['const { x } = ball', {}],
  ] as const)
    assert.deepEqual(movesIn({ name: 'planted.ts', text }), moves, text)
})
