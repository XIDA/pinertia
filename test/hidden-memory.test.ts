// What a running world remembers and a save does not hold. A loaded game goes on with the same bits only if each such field is made anew, comes from the
// solids, or cannot change a bit. Here, each field has its place in one of these lists, and before each step the ones that are made anew get nonsense.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type World } from '../src/index.ts'
import { BALL_FIELDS, CONTACT_FIELDS, MOVER_FIELDS, WORLD_FIELDS } from '../src/solver/save.ts'
import { Ball, Contact, Mover, SolverWorld } from '../src/solver/world.ts'
import { crowds } from '../src/crowds.ts'
import { solverOf } from './crowd-scenes.ts'
import { MANY } from './pushed-shapes.ts'
import { randomGame } from './random-game.ts'
import { dice } from './support.ts'

const words = (text: string): string[] => text.trim().split(/\s+/)

interface Fields {
  readonly saved: readonly string[]
  /** `put` makes them, so they are the same in a world with the same solids. */
  readonly fromSolids: string[]
  /** A step writes them before it reads them. */
  readonly anew: string[]
  /** The others, and why they cannot change a bit. */
  readonly others: string[]
}
const WORLD: Fields = {
  saved: WORLD_FIELDS,
  fromSolids: words('parts mostThrow onHit onMeet onBallHit'),
  anew: words('strained now nextMotorTick sharesPart motorsIdle'),
  others: [
    // Lists of what is saved, with an own place in the save.
    ...words('movers balls contacts'),
    // Each step begins with an empty one, or fills it before it reads. Only their room stays.
    ...words('there rows spareContacts group groups ways wayNumbers'),
    // All are in it after a load. What stands still leaves it in the next step.
    'awake',
    // It has room for the next step, and sorts and searches all again. Equal times go by the places of the balls.
    'meetings',
    // The start of each tick sets it, and nothing searches before the first one.
    'isNewTick',
    // `jump` asks for it before the next step. A load gives it `lastLength`, which is the same.
    'stepLength',
    // The grid gives the parts near a place in the order of their numbers, whatever its cells are.
    ...words('gridReady partsOf cellSize gridX gridY gridWidth gridHeight grid'),
    // They only count, and are compared with what was counted in the same world.
    ...words('boxesOfMovers searchNumber'),
    // What the world was made with, and what listens.
    ...words('crowds recordWays onMoved'),
  ],
}
const MOVER: Fields = {
  saved: MOVER_FIELDS,
  fromSolids: words(
    'oz xx xy xz yx yy yz zx zy zz kind drivenByCode parts midX midY halfX halfY own low high inverseInertia pushOn pushOff maxSpeed isFree brake hangX hangY',
  ),
  anew: words('line mostHeld speedBefore holdBefore solveTurn work workBefore fastest'),
  // `tight` is measured again in each tick. `pulled` is 0, or made anew for what gravity can turn.
  others: words('id tight pulled'),
}
const BALL: Fields = {
  saved: BALL_FIELDS,
  fromSolids: words('outline'),
  anew: words(
    `start brakedX brakedY changedAt hops pushedX pushedY pushedZ touched line inPile partTime partHit partCorner moverTime moverHit moverCorner
    pressLimit momentTime momentContacts momentRests stepContacts wasHeld startSpeedSquared startSpinSquared passTime wayVx wayVy wayVz`,
  ),
  others: [
    // They have their own places in the save.
    ...words('hopsOff through passing wasInCrowd leftDeep'),
    // The `force` of the game writes it before each step, and without one it is 0.
    ...words('pullX pullY pullZ'),
    // Always 0 for a ball. Each step writes that of a shape.
    'mostBraked',
    // Only true inside of a step.
    'inCrowd',
    // Every ball looks for all in each step.
    ...words('mustSearch mustSearchCarried mustSearchMeetings row'),
    // The chains of its contacts, which are in the save in their order.
    ...words('firstContact contactCount'),
    // Made from the box of near parts and from those of the movers. Both are in the save.
    ...words('near nearMovers boxesSeen'),
  ],
}
const CONTACT: Fields = {
  saved: CONTACT_FIELDS,
  fromSolids: [],
  anew: words(
    `live closing nx ny nz gap nest leverX leverY leverZ leverNormal wantedSpeed oldCurveSpeed hop speedOnCurve paysHops speedBefore impulseForSpeed
    slipX slipY slipZ push rubX rubY rubZ brake turnX turnY turnZ settledAt seenPush seenRubX seenRubY seenRubZ wayPush wayRubX wayRubY wayRubZ`,
  ),
  // In the save with the next one, only if a brake did something. After each step, all that are left are old ones.
  others: words('nextOfBall lastTurnX lastTurnY lastTurnZ isOld'),
}

test('each field of a running world is in its save, or there is a reason why not', () => {
  for (const [like, { saved, fromSolids, anew, others }] of [
    [new SolverWorld(), WORLD],
    [new Mover(), MOVER],
    [new Ball(), BALL],
    [new Contact(), CONTACT],
  ] as const) {
    const name = like.constructor.name
    const listed = [...saved, ...fromSolids, ...anew, ...others]
    assert.deepEqual(
      Object.keys(like).filter((field) => !listed.includes(field)),
      [],
      `${name}: is it in the save? If not, a loaded game may go another way. Put each of them into one of the lists`,
    )
    assert.deepEqual(listed.filter((field, i) => !(field in like) || listed.indexOf(field) !== i), [], `${name}: gone, or in two lists`) // prettier-ignore
  }
})

type Row = Record<string, unknown>
/** NaN shows what is used in a sum, and a large number what is only compared. */
function spoil(it: object, fields: readonly string[], number: number): void {
  const row = it as Row
  for (const field of fields) {
    const value = row[field]
    if (typeof value === 'number') row[field] = number
    else if (typeof value === 'boolean') row[field] = !value
    else if (value === null) row[field] = { ball: 0, x: 0, y: 0, z: 0 }
    else spoil(value!, Object.keys(value!), number)
  }
}
function spoilAll(world: World, number: number): void {
  const solver = solverOf(world)
  spoil(solver, WORLD.anew, number)
  for (const mover of solver.movers) spoil(mover, MOVER.anew, number)
  for (const ball of solver.balls) spoil(ball, BALL.anew, number)
  for (const contact of solver.contacts) spoil(contact, CONTACT.anew, number)
}

for (const options of [{}, { crowds }])
  test(`nonsense in all that a step makes anew changes no bit${options.crowds ? ', with crowds' : ''}`, () => {
    for (let seed = 1; seed <= 6 * MANY; seed++) {
      const worlds = [createWorld(options), createWorld(options)]
      const d = dice(seed)
      randomGame(seed, worlds, () => {
        spoilAll(worlds[1]!, d.pick([NaN, 1e9, -7]))
        assert.deepEqual(worlds[1]!.save(), worlds[0]!.save(), `game ${seed}`)
      })
    }
  })
