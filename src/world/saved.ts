// What a save of a world holds, and how a running game goes on in a world whose solids are not the same any more.
import type { Pose } from '../base/api.ts'
import { STEPS_PER_SECOND } from '../base/limits.ts'
import type { SavedBalls } from './balls.ts'
import type { SavedWaits } from './letting-go.ts'
import type { SavedPushed } from './pushed.ts'
import type { SavedSensors } from './sensors.ts'
import type { SavedSolids, Solids } from './solids.ts'
import { Ball, Mover } from '../solver/world.ts'
import { ballIn, moverIn, rowOfBall, rowOfMover, type SavedGame } from '../solver/save.ts'

/**
 * In steps, a microsecond: two calls for one flipper that are not farther apart are for one moment.
 * Chosen: a clock that a game adds up from its steps is wrong by less for hours, if it begins at 0, and nobody feels a microsecond.
 */
export const ONE_PRESS = 1e-6 * STEPS_PER_SECOND
/** In steps, at the start of a step: an older press is of no use after it, because it can replace no other one any more, see duePresses(). */
export const OLDEST = 1 - 2 * ONE_PRESS

export interface Press {
  id: string
  on: boolean
  /** In steps from the start of the next one, or up to two times ONE_PRESS before it, see duePresses(). */
  after: number
}
export interface Saved {
  solids: SavedSolids
  engine: SavedGame
  balls: SavedBalls
  off: string[]
  sensors: SavedSensors
  goals: [string, number][]
  places: [string, Pose][]
  presses: Press[]
  waits: SavedWaits
  pushed: SavedPushed
}

/**
 * The save for a world whose solids are not the same any more. `own` is what that world says of itself. A solid with the same id and motion goes on as it
 * was, in its new form. All others are as in `own`. The balls forget what they touched, and the solver finds it again.
 */
export function carryOver(saved: Saved, own: Saved, solids: Solids): Saved {
  const old = new Map(saved.solids.solids.map((row) => [row[0], row]))
  const goesOn = new Set<string>()
  const numbers = new Map<number, number>()
  // Unused and new movers start without any wait or contact history from the destination.
  const movers = own.engine.movers.map(() => new Mover())
  for (const [id, , motion, number, moverId, , way] of own.solids.solids) {
    const was = old.get(id)
    if (was?.[2] !== motion) {
      if (moverId < 0) continue
      const from = moverIn(own.engine.movers[moverId]!)
      const fresh = movers[moverId]!
      fresh.position = from.position
      fresh.ox = from.ox
      fresh.oy = from.oy
      if (motion === 'carried' && !from.waiting) {
        fresh.middleVx = from.middleVx
        fresh.middleVy = from.middleVy
      } else if (motion === 'hinge') {
        fresh.on = from.on
        fresh.speed = from.speed
        fresh.speedToCome = from.speedToCome
        fresh.atStop = from.atStop
      }
      continue
    }
    goesOn.add(id)
    numbers.set(was[3], number)
    if (moverId < 0) continue
    // The saved motion includes the push limit's recovery. No field in this row refers to a part or ball.
    const mover = moverIn(saved.engine.movers[was[4]]!)
    const { ox, oy, low, high } = solids.get(id).movement!.mover
    if (was[6] !== way) {
      // The stops are the other way round now, and the solver counts from the rest position.
      mover.position *= -1
      mover.speed *= -1
      mover.acceleration *= -1
      mover.speedToCome *= -1
    }
    if (motion !== 'carried') Object.assign(mover, { ox, oy })
    mover.position = Math.max(low, Math.min(high, mover.position))
    mover.atStop &&= mover.position === low || mover.position === high
    movers[moverId] = mover
  }

  const balls = saved.engine.balls.map((row) => {
    if (row.length === 0) return row
    const ball = ballIn(row)
    return rowOfBall(Object.assign(ball, { lastPart: -1, carrierPart: -1, squeezedBy: -1, justPlaced: !ball.parked }))
  })
  // A pushed solid has a place between the balls.
  const pushed = saved.pushed.filter(({ id }) => goesOn.has(id))
  const passing = saved.engine.passing.map((owners) => owners.flatMap((number) => numbers.get(number) ?? []))
  for (const { id, place } of saved.pushed) {
    balls[place] = []
    if (!goesOn.has(id)) passing[place] = []
  }
  for (const body of own.pushed) {
    const was = pushed.find(({ id }) => id === body.id)
    const ownBody = ballIn(own.engine.balls[body.place]!)
    const from = was ? ballIn(saved.engine.balls[was.place]!) : ownBody
    const { z, radius, mass, inverseMass } = ownBody
    // A hold hides velocity for one step. The stored velocity includes pushes made since then.
    const { active, x, y, vx, vy } = from
    const now = Object.assign(new Ball(), { active, x, y, vx, vy, z, radius, mass, inverseMass })
    let place = was?.place ?? -1
    if (!was) {
      // The first empty place, or the list would grow each time that somebody edits the table.
      place = balls.findIndex((_, i) => !saved.balls.names[i] && pushed.every((one) => one.place !== i))
      if (place < 0) place = balls.length
      pushed.push({ ...body, place })
    }
    now.justPlaced = true
    balls[place] = rowOfBall(now)
  }
  const { through, crowd, world } = saved.engine
  const isKept = ([id]: readonly [string, ...unknown[]]): boolean => goesOn.has(id)
  return {
    solids: own.solids,
    engine: {
      world,
      movers: movers.map(rowOfMover),
      balls,
      passing: balls.map((_, i) => passing[i] ?? []),
      ...(through && { through: balls.map((_, i) => through[i] ?? []) }),
      ...(crowd && { crowd }),
      contacts: [],
    },
    balls: saved.balls,
    off: [...saved.off.filter((id) => goesOn.has(id)), ...own.off.filter((id) => !goesOn.has(id))],
    sensors: saved.sensors.filter(isKept),
    goals: saved.goals.filter(isKept),
    places: saved.places.filter(isKept),
    // A flipper that is as in `own` keeps its presses, too. Else, it could stay up.
    presses: [...saved.presses.filter(({ id }) => goesOn.has(id)), ...own.presses.filter(({ id }) => !goesOn.has(id))],
    waits: saved.waits.filter(isKept),
    pushed,
  }
}
