// What a save of a world holds, and how a running game goes on in a world whose solids are not the same any more.
import type { Pose } from '../base/api.ts'
import type { Seconds } from '../base/units.ts'
import type { SavedBalls } from './balls.ts'
import type { SavedWaits } from './letting-go.ts'
import type { SavedPushed } from './pushed.ts'
import type { SavedSensors } from './sensors.ts'
import type { SavedSolids, Solids } from './solids.ts'
import { Ball, Mover } from '../solver/world.ts'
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
  // Rebuild contact memory and bounds, including those of unused slots. A matching mover also remembers whether it was blocked.
  const movers = own.engine.movers.map(() => new Mover())
  for (const [id, , motion, number, moverId, , way] of own.solids.solids) {
    const was = old.get(id)
    const same = was?.[2] === motion
    if (same) {
      goesOn.add(id)
      numbers.set(was[3], number)
    }
    if (moverId < 0) continue
    const from = moverIn(same ? saved.engine.movers[was[4]]! : own.engine.movers[moverId]!)
    const { ox, oy, low, high } = solids.get(id).movement!.mover
    const mover = movers[moverId]!
    // The solver counts from rest, so reversing the stops reverses the angle and its speed.
    const sign = same && was[6] !== way ? -1 : 1
    mover.position = Math.max(low, Math.min(high, sign * from.position))
    if (same) mover.timesBlocked = from.timesBlocked
    mover.ox = ox
    mover.oy = oy
    if (motion === 'carried') {
      mover.ox = from.ox
      mover.oy = from.oy
      if (!from.waiting) {
        mover.middleVx = from.middleVx
        mover.middleVy = from.middleVy
      }
    } else if (motion === 'hinge') {
      mover.on = from.on
      mover.speed = sign * from.speed
      mover.speedToCome = sign * from.speedToCome
      mover.atStop = from.atStop && (mover.position === low || mover.position === high)
    }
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
    presses: saved.presses.filter(({ id }) => goesOn.has(id)),
    waits: saved.waits.filter(isKept),
    pushed,
  }
}
