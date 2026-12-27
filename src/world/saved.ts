// What a save of a world holds, and how a running game goes on in a world whose solids are not the same any more.
import type { Pose } from '../base/api.ts'
import type { Seconds } from '../base/units.ts'
import type { SavedBalls } from './balls.ts'
import type { SavedWaits } from './letting-go.ts'
import type { SavedPushed } from './pushed.ts'
import type { SavedSensors } from './sensors.ts'
import type { SavedSolids, Solids } from './solids.ts'
import { Ball } from '../solver/world.ts'
import { ballIn, moverIn, rowOfBall, rowOfMover, type SavedGame } from '../solver/save.ts'

export interface Press {
  id: string
  on: boolean
  after: Seconds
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
  const movers = [...own.engine.movers]
  for (const [id, , motion, number, moverId, , way] of own.solids.solids) {
    const was = old.get(id)
    if (was?.[2] !== motion) {
      // Keep the destination pose, but its last step did not happen in the saved game.
      if (moverId >= 0) {
        const ownMover = moverIn(movers[moverId]!)
        ownMover.timesBlocked = 0
        movers[moverId] = rowOfMover(ownMover)
      }
      continue
    }
    goesOn.add(id)
    numbers.set(was[3], number)
    if (moverId < 0) continue
    const mover = moverIn(saved.engine.movers[was[4]]!)
    const { ox, oy, low, high } = solids.get(id).movement!.mover
    if (was[6] !== way) {
      // The stops are the other way round now, and the solver counts from the rest position.
      mover.position *= -1
      mover.speed *= -1
      mover.acceleration *= -1
      mover.speedToCome *= -1
    }
    // Only a 'carried' one is somewhere else than its solid says. A flipper turns around its new pivot.
    if (motion !== 'carried') Object.assign(mover, { ox, oy })
    mover.position = Math.max(low, Math.min(high, mover.position))
    mover.atStop &&= mover.position === low || mover.position === high
    movers[moverId] = rowOfMover(mover)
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
    let now = ballIn(own.engine.balls[body.place]!)
    let place = was?.place ?? -1
    if (was) {
      const { active, x, y, vx, vy } = ballIn(saved.engine.balls[was.place]!)
      // The new outline sets the size and mass. No contact or mover index from the destination belongs to this save.
      const { z, radius, mass, inverseMass } = now
      now = Object.assign(new Ball(), { active, x, y, vx, vy, z, radius, mass, inverseMass })
    } else {
      now.held = false
      now.squeezedBy = -1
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
      movers,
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
    presses: saved.presses.filter(({ id }) => goesOn.has(id)),
    waits: saved.waits.filter(isKept),
    pushed,
  }
}
