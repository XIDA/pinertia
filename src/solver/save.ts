// Save and load a running game. The solids themselves are not saved: put the same ones first, then load.
// The saved state is plain data. It can go through JSON and back: all numbers are finite, and numbers survive JSON exactly, except -0.
// After loading, the game goes on with the same bits as if it had never been saved.

import { no } from '../base/errors.ts'
import { STEP } from '../base/limits.ts'
import { canUse } from '../base/math.ts'
import { FAR, SHORTEST_PIECE } from './constants.ts'
import { listContacts } from './contacts.ts'
import { buildGrid } from './grid.ts'
import { Meetings } from './meetings.ts'
import { empty } from './math.ts'
import { boxMover, SPARE, wakeMover } from './near-movers.ts'
import { emptyPlace, isEmpty } from './places.ts'
import { Ball, Contact, Groups, Hop, Mover, SolverWorld } from './world.ts'

export const WORLD_FIELDS = [
  'gravityX',
  'gravityY',
  'gravityZ',
  'time',
  'noBounceSpeed',
  'ballBounce',
  'ballFriction',
  'maxEvents',
  'events',
  'jointSolves',
  'holds',
  'stepsGivenUp',
  'overlaps',
  'lastPushLength',
  'lastLength',
  'drag',
] as const
export const MOVER_FIELDS = [
  'on',
  'position',
  'speed',
  'acceleration',
  'speedTime',
  'speedToCome',
  'atStop',
  'holdImpulse',
  'waiting',
  'timesBlocked',
  'slowed',
  'ox',
  'oy',
  'middleVx',
  'middleVy',
  // A moving one has room in its box. The box decides which balls look again when its speed changes, and a look from a later place finds other last digits.
  'minX',
  'minY',
  'maxX',
  'maxY',
] as const
export const BALL_FIELDS = [
  'active',
  'parked',
  'x',
  'y',
  'z',
  'vx',
  'vy',
  'vz',
  'wx',
  'wy',
  'wz',
  'radius',
  'mass',
  'inverseMass',
  'inverseInertia',
  'ownGravity',
  'bounce',
  'grip',
  'gravityX',
  'gravityY',
  'gravityZ',
  'ax',
  'ay',
  'az',
  'owed',
  'held',
  'squeezedBy',
  'timesHeld',
  'justPlaced',
  'lastPart',
  'carrierPart',
  'carrierSpeed',
  'carrierCorner',
  'touchTime',
  'leftCarrier',
  'rolls',
  'restX',
  'restY',
  'restZ',
  'pushEnds',
  'swings',
  'swingX',
  'swingY',
  'swingZ',
  'swingWay',
  'swingsOnIt',
  'swingTime',
  // The place of the list of near parts decides its order, and the order decides ties.
  'nearMinX',
  'nearMinY',
  'nearMaxX',
  'nearMaxY',
] as const
export const CONTACT_FIELDS = ['ball', 'part', 'other', 'corner', 'lastPush', 'lastRubX', 'lastRubY', 'lastRubZ'] as const
const HOP_FIELDS = ['part', 'corner', 'speed', 'age', 'nx', 'ny', 'nz'] as const
const TURN_FIELDS = ['lastTurnX', 'lastTurnY', 'lastTurnZ'] as const

/** Stands for -0, of which JSON makes 0. The balls would move the same way without it, but a spin of -0 would come back as 0. */
const MINUS_ZERO = '-0'

type Row = (number | boolean | string)[]

const CROWD_FIELDS = ['wasInCrowd', 'leftDeep'] as const

export interface SavedGame {
  world: Row
  movers: Row[]
  /** One for each place. That of an empty place is empty. */
  balls: Row[]
  /** For each ball, the owners that let it through. */
  passing: number[][]
  /** For each ball, the balls that it goes through. Only if there are some. */
  through?: number[][]
  /** For each ball, the curves that it follows. Only if there are some. */
  hops?: Row[][]
  /** The places of the balls that belonged to a crowd, and of those with `leftDeep`. Only of a world with crowds. */
  crowd?: number[][]
  contacts: Row[]
  /** What the brakes did at each contact. Only if they did something. */
  turns?: Row[]
}

const isInUse = ({ part }: Hop): boolean => part >= 0

export function saveGame(world: SolverWorld): SavedGame {
  if (!world.gridReady) buildGrid(world)
  return {
    world: read(world, WORLD_FIELDS),
    movers: world.movers.map(rowOfMover),
    balls: world.balls.map((ball) => (isEmpty(ball) ? [] : rowOfBall(ball))),
    passing: world.balls.map((ball) => [...ball.passing]),
    ...(world.balls.some(({ through }) => through.length) && { through: world.balls.map(({ through }) => [...through]) }),
    ...(world.balls.some(({ hopsOff }) => hopsOff.some(isInUse)) && {
      hops: world.balls.map(({ hopsOff }) => hopsOff.filter(isInUse).map((hop) => read(hop, HOP_FIELDS))),
    }),
    ...(world.crowds && {
      crowd: CROWD_FIELDS.map((field) => world.balls.flatMap((ball, id) => (ball[field] ? id : []))),
    }),
    contacts: world.contacts.map((contact) => read(contact, CONTACT_FIELDS)),
    ...(world.contacts.some((contact) => TURN_FIELDS.some((field) => contact[field])) && {
      turns: world.contacts.map((contact) => read(contact, TURN_FIELDS)),
    }),
  }
}

export function noSave(what: string): never {
  return no(
    'wrong-save',
    'This saved game',
    what,
    'use another save. If the game wrote this one, look for the step that broke it',
  )
}

const FRESH = new SolverWorld()
const isFresh = (value: number, field: string): boolean => value === FRESH[field as keyof SolverWorld]
const isShare = (value: number): boolean => value >= 0 && value <= 1
/** Only compared with other places, never multiplied. */
const isAnywhere = (): boolean => true
const isLength = (value: number): boolean => value > SHORTEST_PIECE && value <= STEP
/** All that a running game can hold there. With another number, a step could last for ever, or divide by 0. */
const RANGES: Readonly<Record<string, (value: number, field: string) => boolean>> = {
  // No game can change these.
  ...{ noBounceSpeed: isFresh, maxEvents: isFresh },
  ...{ ballBounce: isShare, ballFriction: isShare, bounce: isShare, grip: isShare, slowed: isShare },
  lastLength: isLength,
  drag: (value) => value >= 0 && canUse(value),
  lastPushLength: (value) => value === FRESH.lastPushLength || isLength(value),
  owed: (value) => value === 0 || isLength(value * 2),
  position: (value) => Math.abs(value) <= FAR,
  ...{ minX: isAnywhere, minY: isAnywhere, maxX: isAnywhere, maxY: isAnywhere },
  ...{ nearMinX: isAnywhere, nearMinY: isAnywhere, nearMaxX: isAnywhere, nearMaxY: isAnywhere },
  timesBlocked: Number.isSafeInteger,
}

/** A hole in a list, which `every` and `forEach` leave out, is found like something undefined. */
const isList = (list: unknown): list is readonly unknown[] => Array.isArray(list) && !list.includes(undefined)

/** Each field has the type that it has in `like`. A number that is not finite becomes null in JSON, and would spread through the whole game. */
function checkRows<T extends object>(kind: string, rows: readonly Row[], fields: readonly (keyof T & string)[], like: T): void {
  if (!isList(rows)) noSave(`it has no list for each ${kind}`)
  rows.forEach((row, i) => {
    if (kind === 'ball' && Array.isArray(row) && row.length === 0) return
    if (!Array.isArray(row) || row.length !== fields.length) noSave(`${kind} ${i + 1} is cut or too long`)
    const isRight = (value: unknown, meant: unknown): boolean =>
      value === MINUS_ZERO
        ? typeof meant === 'number'
        : typeof value === typeof meant && (typeof value !== 'number' || Number.isFinite(value))
    const wrong = fields.find((field, k) => !isRight(row[k], like[field]))
    if (wrong)
      noSave(`"${wrong}" of ${kind} ${i + 1} is ${typeof like[wrong] === 'number' ? 'not a number' : 'neither true nor false'}`)
    const odd = fields.find((field, k) => {
      const value = row[k] === MINUS_ZERO ? -0 : row[k]!
      return typeof value === 'number' && !(RANGES[field] ?? canUse)(value, field)
    })
    if (odd) noSave(`"${odd}" of ${kind} ${i + 1} is ${row[fields.indexOf(odd)]}, and no game has that`)
  })
}

/** An error if something in it is missing or has another type. Whether it fits the solids is for the caller to know. */
export function checkGame({ world, movers, balls, passing, through, hops, crowd, contacts, turns }: SavedGame): void {
  checkRows('world', [world], WORLD_FIELDS, new SolverWorld())
  checkRows('mover', movers, MOVER_FIELDS, new Mover())
  checkRows('ball', balls, BALL_FIELDS, new Ball())
  checkRows('contact', contacts, CONTACT_FIELDS, new Contact())
  if (turns !== undefined) checkRows('contact', turns, TURN_FIELDS, new Contact())
  if (hops !== undefined && !isList(hops)) noSave('its hops are no list')
  hops?.forEach((rows) => checkRows('hop', rows, HOP_FIELDS, new Hop()))
  const areLists = (lists: readonly number[][], isRight: (one: number) => boolean, length = balls.length): boolean =>
    isList(lists) && lists.length === length && lists.every((list) => isList(list) && list.every(isRight))
  const isBall = (place: number): boolean => Number.isInteger(place) && balls[place] !== undefined
  if (
    !areLists(passing, Number.isInteger) ||
    (through !== undefined && !areLists(through, isBall)) ||
    (crowd !== undefined && !areLists(crowd, isBall, 2)) ||
    (hops && hops.length !== balls.length) ||
    (turns && turns.length !== contacts.length)
  )
    noSave('its lists for each ball are broken')
}

/**
 * After `checkGame`. `arrange` gives the parts and movers their places of the save. The parts and the outlines of balls
 * belong to the solids, so the caller sets what is switched off and the outlines, and then calls listAgain().
 */
export function loadGame(world: SolverWorld, saved: SavedGame, arrange: () => void): void {
  arrange()
  write(world, WORLD_FIELDS, saved.world)
  if (!world.gridReady) buildGrid(world)
  // `jump` asks for it before the next step.
  world.stepLength = world.lastLength
  empty(world.awake)
  // Or they would keep the contacts of the pile before.
  world.groups = new Groups()
  world.group = []
  saved.movers.forEach((row, id) => {
    const mover = write(world.movers[id]!, MOVER_FIELDS, row)
    mover.tight.isRight = false
    // The box of a changed solid or of a broken save does not hold it.
    boxMover(world, mover, 0, 0, SPARE)
    wakeMover(world, id)
  })
  world.balls = saved.balls.map((row, i) => {
    const hopsOff = (saved.hops?.[i] ?? []).map((hop) => write(new Hop(), HOP_FIELDS, hop))
    return Object.assign(ballIn(row), { passing: [...saved.passing[i]!], through: [...(saved.through?.[i] ?? [])], hopsOff })
  })
  saved.crowd?.forEach((ids, i) => ids.forEach((id) => (world.balls[id]![CROWD_FIELDS[i]!] = true)))
  world.strained = null
  world.meetings = new Meetings(world.balls.length)
  const contacts = saved.contacts.map((row) => write(new Contact(), CONTACT_FIELDS, row))
  saved.turns?.forEach((row, i) => write(contacts[i]!, TURN_FIELDS, row))
  listContacts(world, contacts)
}

/** After `checkGame`: does nothing in it move or turn a ball out of a level plane? */
export function isLevel({ world, balls, contacts, turns = [] }: SavedGame): boolean {
  const areZero = <T>(rows: readonly Row[], fields: readonly T[], names: readonly T[]): boolean =>
    rows.every((row) => names.every((name) => !Number(row[fields.indexOf(name)])))
  return (
    areZero([world], WORLD_FIELDS, ['gravityZ']) &&
    areZero(balls, BALL_FIELDS, ['vz', 'wx', 'wy', 'gravityZ', 'az', 'restZ']) &&
    areZero(contacts, CONTACT_FIELDS, ['lastRubZ']) &&
    areZero(turns, TURN_FIELDS, ['lastTurnX', 'lastTurnY'])
  )
}

export const rowOfBall = (ball: Ball): Row => read(ball, BALL_FIELDS)
export const rowOfMover = (mover: Mover): Row => read(mover, MOVER_FIELDS)
export const ballIn = (row: Row): Ball => (row.length > 0 ? write(new Ball(), BALL_FIELDS, row) : emptyPlace())
export const moverIn = (row: Row): Mover => write(new Mover(), MOVER_FIELDS, row)

function read<T>(from: T, fields: readonly (keyof T)[]): Row {
  return fields.map((field) => (Object.is(from[field], -0) ? MINUS_ZERO : (from[field] as number | boolean | string)))
}

function write<T>(to: T, fields: readonly (keyof T)[], row: Row): T {
  fields.forEach((field, i) => {
    to[field] = (row[i] === MINUS_ZERO ? -0 : row[i]!) as T[keyof T]
  })
  return to
}
