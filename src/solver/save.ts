// Save and load a running game. The solids themselves are not saved: put the same ones first, then load.
// The saved state is plain data. It can go through JSON and back: all numbers are finite, and numbers survive JSON exactly, except -0.
// After loading, the game goes on with the same bits as if it had never been saved.

import { no } from '../base/errors.ts'
import { buildGrid } from './grid.ts'
import { Meetings } from './meetings.ts'
import { Ball, Contact, type SolverWorld } from './world.ts'

const WORLD_FIELDS = [
  'gravityX',
  'gravityY',
  'gravityZ',
  'time',
  'noBounceSpeed',
  'ballBounce',
  'ballFriction',
  'motorTick',
  'tickLength',
  'maxEvents',
  'events',
  'jointSolves',
  'holds',
  'stepsGivenUp',
  'overlaps',
] as const
const PART_FIELDS = ['role', 'asksGame'] as const
const MOVER_FIELDS = [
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
] as const
const BALL_FIELDS = [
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
  'held',
  'squeezedBy',
  'timesHeld',
  'justPlaced',
  'curvePart',
  'curveSpeed',
  'curveCorner',
  'carrierPart',
  'carrierSpeed',
  'carrierCorner',
  'touchTime',
  'leftCarrier',
  'rolls',
  'restX',
  'restY',
  'restZ',
  'swings',
  'swingX',
  'swingY',
  'swingZ',
  'swingWay',
  'swingTime',
  // The place of the list of near parts decides its order, and the order decides ties.
  'nearMinX',
  'nearMinY',
  'nearMaxX',
  'nearMaxY',
] as const
const CONTACT_FIELDS = ['ball', 'part', 'other', 'corner', 'lastPush', 'lastRubX', 'lastRubY', 'lastRubZ'] as const
const TURN_FIELDS = ['lastTurnX', 'lastTurnY', 'lastTurnZ'] as const

/** Stands for -0, of which JSON makes 0. The balls would move the same way without it, but a spin of -0 would come back as 0. */
const MINUS_ZERO = '-0'

type Row = (number | boolean | string)[]

export interface SavedGame {
  world: Row
  parts: Row[]
  movers: Row[]
  balls: Row[]
  /** For each ball, the owners that let it through. */
  passing: number[][]
  /** For each ball, the balls that it goes through. Only if there are some. */
  through?: number[][]
  contacts: Row[]
  /** What the brakes did at each contact. Only if they did something. */
  turns?: Row[]
}

export function saveGame(world: SolverWorld): SavedGame {
  if (!world.gridReady) buildGrid(world)
  return {
    world: read(world, WORLD_FIELDS),
    parts: world.parts.map((part) => read(part, PART_FIELDS)),
    movers: world.movers.map((mover) => read(mover, MOVER_FIELDS)),
    balls: world.balls.map((ball) => read(ball, BALL_FIELDS)),
    passing: world.balls.map((ball) => [...ball.passing]),
    ...(world.balls.some(({ through }) => through.length) && { through: world.balls.map(({ through }) => [...through]) }),
    contacts: world.contacts.map((contact) => read(contact, CONTACT_FIELDS)),
    ...(world.contacts.some((contact) => contact.lastTurnX || contact.lastTurnY || contact.lastTurnZ) && {
      turns: world.contacts.map((contact) => read(contact, TURN_FIELDS)),
    }),
  }
}

/** A number that is not finite becomes null in JSON. It would spread through the whole game. */
function refuseHoles(kind: string, rows: readonly Row[], fields: readonly string[]): void {
  rows.forEach((row, i) => {
    const hole = fields.findIndex((_, k) => row[k] === null || (typeof row[k] === 'number' && !Number.isFinite(row[k])))
    if (hole >= 0) {
      const what = `"${fields[hole]}" of ${kind} ${i + 1} is not a number`
      no('wrong-save', 'This saved game', what, 'use another save. If the game wrote this one, look for the step that broke it')
    }
  })
}

/** Either all of it or, with an error, nothing. Like the parts, outlines of balls belong to the solids, so the caller sets them, and then calls listAgain(). */
export function loadGame(world: SolverWorld, saved: SavedGame): void {
  if (saved.parts.length !== world.parts.length || saved.movers.length !== world.movers.length) {
    no('wrong-save', 'This saved game', 'it is from a world with other solids', 'put the same solids in the same order first')
  }
  refuseHoles('world', [saved.world], WORLD_FIELDS)
  refuseHoles('part', saved.parts, PART_FIELDS)
  refuseHoles('mover', saved.movers, MOVER_FIELDS)
  refuseHoles('ball', saved.balls, BALL_FIELDS)
  refuseHoles('contact', saved.contacts, CONTACT_FIELDS)
  refuseHoles('contact', saved.turns ?? [], TURN_FIELDS)
  write(world, WORLD_FIELDS, saved.world)
  saved.parts.forEach((row, i) => write(world.parts[i]!, PART_FIELDS, row))
  if (!world.gridReady) buildGrid(world)
  saved.movers.forEach((row, i) => write(world.movers[i]!, MOVER_FIELDS, row))
  world.balls = saved.balls.map((row, i) => {
    const ball = new Ball()
    write(ball, BALL_FIELDS, row)
    ball.passing = [...saved.passing[i]!]
    ball.through = [...(saved.through?.[i] ?? [])]
    return ball
  })
  world.strained = null
  world.meetings = new Meetings(world.balls.length)
  world.contacts = saved.contacts.map((row, i) => {
    const contact = new Contact()
    write(contact, CONTACT_FIELDS, row)
    if (saved.turns) write(contact, TURN_FIELDS, saved.turns[i]!)
    return contact
  })
}

function read<T>(from: T, fields: readonly (keyof T)[]): Row {
  return fields.map((field) => (Object.is(from[field], -0) ? MINUS_ZERO : (from[field] as number | boolean | string)))
}

function write<T>(to: T, fields: readonly (keyof T)[], row: Row): void {
  if (row.length !== fields.length)
    no(
      'wrong-save',
      'This saved game',
      `it has ${row.length} values instead of ${fields.length}`,
      'load it with the version that saved it',
    )
  fields.forEach((field, i) => {
    to[field] = (row[i] === MINUS_ZERO ? -0 : row[i]!) as T[keyof T]
  })
}
