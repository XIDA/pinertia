// The judge of the search for the next event. The solver remembers what each ball meets next, and looks again only where something has changed.
// The judge remembers nothing: at each event it goes back to the moment of the search, looks at all parts, all movers, and all pairs, and names
// each thing that the solver had forgotten. It changes no bit of the game.
import type { World } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { endPassing, stops } from '../src/solver/ask-game.ts'
import { DEEPEST_REST, timeToPart } from '../src/solver/contact-time.ts'
import { timeToCarried } from '../src/solver/contact-time-moving.ts'
import { goesThrough, isThere } from '../src/solver/contacts.ts'
import { FAR } from '../src/solver/constants.ts'
import { lookAlong, search } from '../src/solver/flight.ts'
import { KEPT } from '../src/solver/meetings.ts'
import { gapNow, standsStill } from '../src/solver/moving.ts'
import { next, timeToShape, timeUntilMeeting } from '../src/solver/next-event.ts'
import { grownBy, toCorners } from '../src/solver/outline.ts'
import { roomBetween } from '../src/solver/shape-overlap.ts'
import { timeToPartFrom, toBody } from '../src/solver/shape-time.ts'
import { surface } from '../src/solver/shapes.ts'
import type { Ball, Part, SolverWorld } from '../src/solver/world.ts'

/** In seconds. Two searches from two places find the same hit at nearly the same moment. */
const SAME_TIME = 1e-6
/** In meters. A slow or grazing hit can differ much more in time. Then the ball must still be so near to what it hits. */
const SAME_PLACE = 2e-6
/** As SHORTEST_LOOK in ask-game.ts. */
const SMALL_WAY = 1e-4
/** So often it looks how deep the ball was between the hit and the moment when the solver would have seen it. */
const LOOKS = 20

/** Looks at each event of all next steps. The list gets one line for each fault, and the judge stops after ten of them. */
export function judgeSearch(world: World): string[] {
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  const faults: string[] = []
  let before = 0
  let time = NaN
  let events = 0
  const looks: Looks = new WeakMap()
  solver.onMoved = () => {
    if (solver.time !== time || solver.now < before) before = 0
    time = solver.time
    events++
    const say = (what: string): void => {
      if (faults.length < 10) faults.push(`event ${events}, ${(solver.time + before).toFixed(6)} s: ${what}`)
    }
    if (faults.length < 10) {
      goTo(solver, before, () => judge(solver, say))
      judgeLists(solver, say)
      judgeContacts(solver, say)
      judgeMarks(solver, looks, say)
    }
    before = solver.now
  }
  return faults
}

/** Everything stands where it is at this moment while `look` runs. Between two events, all ways are straight and all turns even. */
function goTo<T>(world: SolverWorld, moment: number, look: () => T): T {
  const { now } = world
  const way = now - moment
  const balls = world.there.map((id) => world.balls[id]!)
  const places = balls.map(({ x, y, z }) => ({ x, y, z }))
  const turns = world.movers.map(({ position, ox, oy }) => ({ position, ox, oy }))
  if (way !== 0) {
    for (const ball of balls) {
      if (ball.held || !ball.active) continue
      ball.x -= ball.vx * way
      ball.y -= ball.vy * way
      ball.z -= ball.vz * way
    }
    for (const mover of world.movers) {
      if (mover.waiting) continue
      mover.position -= mover.speed * way
      mover.ox -= mover.middleVx * way
      mover.oy -= mover.middleVy * way
    }
  }
  world.now = moment
  try {
    return look()
  } finally {
    world.now = now
    balls.forEach((ball, i) => Object.assign(ball, places[i]))
    world.movers.forEach((mover, i) => Object.assign(mover, turns[i]))
  }
}

function judge(world: SolverWorld, say: (fault: string) => void): void {
  // A search that found something right now ends there. The balls behind that one still wait.
  const isWhole = next.time > world.now
  judgeOrder(world, say)
  for (const id of world.there) {
    const ball = world.balls[id]!
    if (ball.search) continue
    // What it passes may have turned, and that shows only when its turn comes.
    const isReached = isWhole || (next.kind !== 'stop' && id < next.first)
    if (ball.passing.length > 0 && !ball.searchCarried && isReached) judgePassing(world, ball, id, say)
    if (!ball.active) continue
    const gapTo = (part: number): number => {
      const it = world.parts[part]!
      return ball.outline ? roomBetween(world, ball, it) : gapNow(world, it, ball.x, ball.y, ball.z, ball.radius)
    }
    // A ball that only rests on a hollow bend flies straight on there. By design, the solver finds the bend again when the ball is DEEPEST_REST in it.
    const mayBeIn = (part: number): number => {
      const { kind, side } = world.parts[part]!
      if (ball.outline || kind !== 'cylinder' || side !== 'hollow' || ball.pressLimit <= 1e-6) return 0
      gapTo(part)
      return -(ball.vx * surface.nx + ball.vy * surface.ny + ball.vz * surface.nz) <= ball.pressLimit ? DEEPEST_REST : 0
    }
    const fixed = { time: ball.partTime, part: ball.partHit, until: world.stepLength, rest: ball.pressLimit, mayBeIn }
    compare(world, `ball ${id} and its fixed part`, fixed, fixedParts(world, ball), gapTo, say)
    // One that hits a fixed part right now looks for the carried ones after that.
    if (ball.searchCarried || (!isWhole && next.kind === 'part' && next.first === id)) continue
    const carried = { time: ball.moverTime, part: ball.moverHit, until: world.nextMotorTick, rest: ball.pressLimit }
    compare(world, `ball ${id} and its carried part`, carried, carriedParts(world, ball), gapTo, say)
  }
  judgePairs(world, say)
  world.movers.forEach((mover, id) => {
    if (mover.speed === 0 || mover.waiting) return
    const stop = world.now + ((mover.speed > 0 ? mover.high : mover.low) - mover.position) / mover.speed
    if (stop < next.time - SAME_TIME) say(`mover ${id} was at its stop at ${stop}, before the event at ${next.time}`)
  })
}

/** A step looks only at the movers that are awake. Names each other one that has a motor or a bearing, or something left of a way, a push, or a jam. */
export function forgottenMovers({ movers, awake }: SolverWorld): string[] {
  const ids = awake.map(({ id }) => id)
  const faults = ids.some((id, i) => id <= ids[i - 1]!) ? [`the movers that are awake are not in order: ${ids.join()}`] : []
  for (const mover of awake)
    if (movers[mover.id] !== mover) faults.push(`the mover ${mover.id} is awake, but another one is there`)
  movers.forEach((mover, id) => {
    if (awake.includes(mover)) return
    const { drivenByCode, isFree, on, atStop, waiting, slowed } = mover
    const { speed, middleVx, middleVy, acceleration, speedToCome, holdImpulse, timesBlocked, work, workBefore, fastest } = mover
    const left = { speed, middleVx, middleVy, acceleration, speedToCome, holdImpulse, timesBlocked, work, workBefore, fastest }
    const names = Object.entries({ ...left, isFree, on, atStop, waiting, hasMotor: !drivenByCode, isSlowed: slowed !== 1 })
    const wrong = names.flatMap(([name, value]) => (value ? [`${name} ${value}`] : []))
    if (wrong.length > 0) faults.push(`no step looks at mover ${id}, but it has: ${wrong.join(', ')}`)
  })
  return faults
}

/** Is each carried part in the box of its mover, and does each ball list all boxes that it can reach, and no other one? After the way to the event. */
function judgeLists(world: SolverWorld, say: (fault: string) => void): void {
  const { movers, parts, there, balls } = world
  forgottenMovers(world).forEach(say)
  movers.forEach((mover, id) => {
    const [c, s] = [Math.cos(mover.position), Math.sin(mover.position)]
    for (const part of mover.parts.map((one) => parts[one]!))
      for (const px of [part.minX, part.maxX])
        for (const py of [part.minY, part.maxY])
          for (const z of [part.minZ, part.maxZ]) {
            const [x, y] = mover.kind === 'slide' ? [px + mover.position, py] : [px * c - py * s, px * s + py * c]
            const atX = mover.ox + mover.xx * x + mover.yx * y + mover.zx * z
            const atY = mover.oy + mover.xy * x + mover.yy * y + mover.zy * z
            const out = Math.max(mover.minX - atX, atX - mover.maxX, mover.minY - atY, atY - mover.maxY)
            if (!(out < 1e-9)) say(`mover ${id}: a corner of its parts is ${out * 1000} mm out of its box`)
            const { isRight, x: middleX, y: middleY, halfX, halfY } = mover.tight
            const outNow = isRight ? Math.max(Math.abs(atX - middleX) - halfX, Math.abs(atY - middleY) - halfY) : 0
            if (!(outNow < 1e-9)) say(`mover ${id}: a corner of its parts is ${outNow * 1000} mm out of its tight box`)
          }
  })
  for (const id of there) {
    const ball = balls[id]!
    // One that is held looks at all movers. The others here have not looked since the last change.
    if (!ball.active || ball.held || ball.search || ball.searchCarried || ball.boxesSeen !== world.boxesOfMovers) continue
    const isIn =
      ball.x - ball.radius > ball.nearMinX - 1e-9 &&
      ball.x + ball.radius < ball.nearMaxX + 1e-9 &&
      ball.y - ball.radius > ball.nearMinY - 1e-9 &&
      ball.y + ball.radius < ball.nearMaxY + 1e-9
    if (!isIn) say(`ball ${id} is out of the box for which it lists the movers`)
    const real = [...movers.keys()].filter((one) => {
      const { minX, minY, maxX, maxY } = movers[one]!
      return !(minX > ball.nearMaxX || maxX < ball.nearMinX || minY > ball.nearMaxY || maxY < ball.nearMinY)
    })
    if (real.join() !== ball.nearMovers.join())
      say(`ball ${id} lists the movers ${ball.nearMovers.join()}, and not ${real.join()}`)
  }
}

/** Is each contact once in the chain of its ball, and nothing else? */
function judgeContacts({ balls, contacts }: SolverWorld, say: (fault: string) => void): void {
  balls.forEach((ball, id) => {
    const own = new Set(contacts.filter((contact) => contact.ball === id))
    let [count, others] = [0, 0]
    for (let one = ball.firstContact; one && count + others <= own.size; one = one.nextOfBall) {
      if (own.has(one)) count++
      else others++
    }
    if (count !== own.size) say(`ball ${id} has ${own.size} contacts, and ${count} of them are in its chain`)
    if (others > 0) say(`the chain of ball ${id} has a contact that is not in the list any more`)
    const names = new Set([...own].map(({ part, other, corner }) => `${part} ${other} ${corner}`))
    if (names.size !== own.size) say(`ball ${id} has a contact twice`)
  })
}

type Inputs = Readonly<Record<string, number | string>>
/** What a ball saw when it looked last, or null if it still waits for its look. */
interface Look {
  /** Grows with each look. */
  count: number
  seen: { readonly count: number; readonly from: Inputs } | null
}
type Looks = WeakMap<Ball, { readonly fixed: Look; readonly carried: Look }>

/** Each look begins with a new time in this field. */
function countLooks(ball: Ball, field: 'partTime' | 'moverTime'): Look {
  const look: Look = { count: 0, seen: null }
  let time = ball[field]
  Object.defineProperty(ball, field, {
    enumerable: true,
    get: () => time,
    set: (value: number) => {
      time = value
      look.count++
    },
  })
  return look
}

/**
 * Has something changed on which an answer depends, and the ball did not look again? A small change of a speed moves a hit by less than the judge
 * can see, but it is a forgotten mark, too. Whatever the search of a ball reads and a hit can change belongs in here.
 */
function judgeMarks(world: SolverWorld, looks: Looks, say: (fault: string) => void): void {
  const { movers, there, balls, now } = world
  for (const id of there) {
    const ball = balls[id]!
    const { held, vx, vy, vz, radius, pressLimit, passing } = ball
    const own: Inputs = { held: Number(held), ...(!held && { vx, vy, vz }), radius, pressLimit, passing: passing.join() }
    const near = held ? [...movers.keys()] : ball.nearMovers
    const forCarried: Record<string, number | string> = {}
    // Far from all movers, it need not look again at each tick.
    if (near.length > 0) Object.assign(forCarried, own, { tick: world.nextMotorTick })
    for (const one of near) {
      const { speed, middleVx, middleVy, waiting } = movers[one]!
      forCarried[`mover ${one}`] = waiting ? 'waits' : `${speed} ${middleVx} ${middleVy}`
    }
    // The others still wait. And one that hits a fixed part right now looks for the carried ones after that.
    const hasLooked = ball.active && !ball.search
    const hasSeenCarried = hasLooked && !ball.searchCarried && ball.partTime > now
    if (!looks.has(ball)) looks.set(ball, { fixed: countLooks(ball, 'partTime'), carried: countLooks(ball, 'moverTime') })
    const { fixed, carried } = looks.get(ball)!
    const compareLooks = (what: string, look: Look, from: Inputs): void => {
      const { count, seen } = look
      look.seen = { count, from }
      if (seen?.count !== count) return
      const changed = Object.keys({ ...seen.from, ...from }).filter((name) => from[name] !== seen.from[name])
      if (changed.length > 0) say(`ball ${id} did not look for the ${what} parts again, after a change of: ${changed.join(', ')}`)
    }
    if (hasLooked) compareLooks('fixed', fixed, own)
    else fixed.seen = null
    if (hasSeenCarried) compareLooks('carried', carried, forCarried)
    else carried.seen = null
  }
}

interface Found {
  time: number
  part: number
}
/** What the solver remembers. A search that gave up says an earlier time, and part -1. */
interface Known extends Found {
  /** It looks no farther than this. */
  until: number
  /** Slower than this into something counts as resting, in m/s. */
  rest: number
  /** The ball may get so deep into this part before the solver looks again, in m. */
  mayBeIn?: (part: number) => number
}

/** `gapTo`: the room between the ball and this part, where both are now. */
function compare(
  world: SolverWorld,
  who: string,
  known: Known,
  real: Found,
  gapTo: (part: number) => number,
  say: (fault: string) => void,
): void {
  const end = Math.min(known.time, known.until)
  if (real.time < end - SAME_TIME) {
    // One that lies on something may already be a little in it.
    const [first, most] = goTo(world, real.time, () => [gapTo(real.part), known.mayBeIn?.(real.part) ?? 0] as const)
    let deepest = Infinity
    for (let i = 1; i <= LOOKS; i++) {
      const moment = real.time + ((end - real.time) * i) / LOOKS
      deepest = Math.min(
        deepest,
        goTo(world, moment, () => gapTo(real.part)),
      )
    }
    if (deepest < Math.min(first, -most) - SAME_PLACE - known.rest * (end - real.time))
      say(`${who}: it meets ${real.part} at ${real.time}, and the solver knows ${known.time}, ${deepest * 1000} mm deep`)
  } else if (known.part >= 0 && end < Math.min(real.time, known.until) - SAME_TIME) {
    const gap = goTo(world, end, () => gapTo(known.part))
    if (gap > SAME_PLACE) say(`${who}: the solver knows ${known.part} at ${end}, but it is ${gap * 1000} mm away`)
  }
}

function earliest(
  world: SolverWorld,
  parts: Iterable<[number, Part]>,
  timeTo: (part: Part, most: number) => number,
  until: number,
): Found {
  const found = { time: FAR, part: -1 }
  for (const [id, part] of parts) {
    search.gaveUp = false
    const time = timeTo(part, Math.min(found.time, until) - world.now)
    // A search that gave up has found no hit.
    if (time >= 0 && !search.gaveUp && world.now + time < found.time) Object.assign(found, { time: world.now + time, part: id })
  }
  return found
}

function fixedParts(world: SolverWorld, ball: Ball): Found {
  if (ball.held) return { time: FAR, part: -1 }
  const until = world.stepLength
  const near = [...world.parts.entries()].filter(
    ([, part]) => part.mover < 0 && stops(ball, part) && isNear(part, ball, until - world.now),
  )
  return earliest(
    world,
    near,
    (part, most) => {
      if (ball.outline) return timeToPartFrom(world, ball, part, most)
      lookAlong(ball, ball.vx, ball.vy, ball.vz, most, ball.pressLimit)
      return timeToPart(part)
    },
    until,
  )
}

/** Can they touch at all? Without this, a game takes ten times as long. */
function isNear(part: Part, ball: Ball, time: number): boolean {
  const far = (place: number, speed: number, low: number, high: number): boolean => {
    const reach = ball.radius + Math.abs(speed) * time + 1e-5
    return low > place + reach || high < place - reach
  }
  if (far(ball.x, ball.vx, part.minX, part.maxX) || far(ball.y, ball.vy, part.minY, part.maxY)) return false
  return ball.outline !== null || !far(ball.z, ball.vz, part.minZ, part.maxZ)
}

function carriedParts(world: SolverWorld, ball: Ball): Found {
  const parts = [...world.parts.entries()].filter(
    ([, part]) => part.mover >= 0 && stops(ball, part) && !(ball.held && standsStill(world.movers[part.mover]!)),
  )
  const { vx, vy, vz } = ball
  if (ball.held) ball.vx = ball.vy = ball.vz = 0
  const found = earliest(
    world,
    parts,
    (part, most) => (ball.outline ? timeToPartFrom(world, ball, part, most) : timeToCarried(world, part, ball, most)),
    world.nextMotorTick,
  )
  Object.assign(ball, { vx, vy, vz })
  return found
}

/** When does it leave what it passes? */
function judgePassing(world: SolverWorld, ball: Ball, id: number, say: (fault: string) => void): void {
  const { passing, passTime } = ball
  /** The moment when it leaves something, seen from now. */
  const leaves = (): number => {
    ball.passing = [...passing]
    endPassing(world, ball)
    const time = ball.passing.length < passing.length ? world.now : ball.passTime
    Object.assign(ball, { passing, passTime, search: false })
    return time
  }
  const real = leaves()
  const known = Math.min(passTime, world.nextMotorTick)
  if (real >= known - SAME_TIME) return
  // The search for that moment goes on in small ways, so it may miss a gap between two pieces that is hardly wider than the ball.
  const later = real + (2 * SMALL_WAY) / (Math.hypot(ball.vx, ball.vy, ball.vz) + 1e-9)
  if (later < known && goTo(world, later, leaves) === later)
    say(`ball ${id}: it leaves what it passes at ${real}, and the solver knows ${passTime}`)
}

function judgePairs(world: SolverWorld, say: (fault: string) => void): void {
  const { there, balls, meetings } = world
  const known = new Map<string, number>()
  const kindOf = (ball: Ball): number => (ball.active ? 1 : ball.parked ? 2 : 0)
  for (let i = 0; i < meetings.pairs; i++) known.set(`${meetings.higher[i]} ${meetings.lower[i]}`, meetings.times[i]!)
  const isOpen = (ball: Ball): boolean => ball.search || ball.searchMeetings
  for (const id of there) {
    const ball = balls[id]!
    if (isOpen(ball)) continue
    // One ball alone does not look for others.
    if (there.length > 1 && meetings.kinds[id] !== kindOf(ball))
      say(`ball ${id} is free, held, or gone now, and does not look for the others`)
    for (const otherId of there) {
      if (otherId >= id) break
      const other = balls[otherId]!
      if (isOpen(other) || goesThrough(ball, otherId)) continue
      if (!((ball.active && isThere(other)) || (other.active && ball.parked))) continue
      search.gaveUp = false
      const time =
        ball.outline || other.outline ? timeToShape(ball, other, world.stepLength - world.now) : timeUntilMeeting(ball, other)
      const real = { time: time < 0 || search.gaveUp ? FAR : world.now + time, part: otherId }
      const it = {
        time: known.get(`${id} ${otherId}`) ?? FAR,
        part: search.gaveUp ? -1 : otherId,
        until: world.stepLength,
        rest: Math.max(ball.pressLimit, other.pressLimit),
      }
      compare(world, `balls ${otherId} and ${id}`, it, real, () => roomOf(ball, other), say)
    }
  }
}

/** The room between two balls or shapes, below 0 if they overlap. */
function roomOf(a: Ball, b: Ball): number {
  if (!a.outline) return b.outline ? roomOf(b, a) : Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - a.radius - b.radius
  const { outline } = b
  if (!outline) return toBody(a, b.x, b.y, b.z) - b.radius
  const grown = grownBy(a.outline, outline.grown, () => outline)
  return toCorners(grown, a.x - b.x, a.y - b.y) - a.outline.r - outline.r
}

/** Of all that the solver remembers, is this the first one? Of equal times: the tick, a stop, the balls in their order, and then the pairs in theirs. */
function judgeOrder(world: SolverWorld, say: (fault: string) => void): void {
  const { there, balls, meetings, now } = world
  let first = { time: world.nextMotorTick, what: 'tick -1 -1' }
  // Its exact time needs the exact place of the mover.
  if (next.kind === 'stop') first = { time: next.time, what: `stop ${next.first} -1` }
  const offer = (time: number, what: string): void => {
    if (time < first.time) first = { time, what }
  }
  for (const id of there) {
    if (first.time <= now) break
    const ball = balls[id]!
    if (ball.passing.length > 0) offer(ball.passTime, `part ${id} -1`)
    if (!ball.active) continue
    offer(ball.partTime, `part ${id} ${ball.partHit}`)
    if (ball.search) say(`ball ${id} waits for a search that never came`)
    if (first.time <= now) break
    offer(ball.moverTime, `carried ${id} ${ball.moverHit}`)
    if (ball.searchCarried) say(`ball ${id} waits for a search of the carried parts that never came`)
  }
  if (first.time > now && there.length > 1) {
    let pair = -1
    for (let i = 0; i < meetings.pairs; i++) if (pair < 0 || meetings.isBefore(i, pair)) pair = i
    if (pair >= 0) {
      const [id, other] = [meetings.higher[pair]!, meetings.lower[pair]!]
      const isTurned = meetings.kinds[id] === KEPT || (balls[other]!.outline !== null && balls[id]!.outline === null)
      offer(meetings.times[pair]!, `balls ${isTurned ? other : id} ${isTurned ? id : other}`)
    }
  }
  const taken = `${next.kind} ${next.first} ${next.second}`
  if (first.what !== taken || first.time !== next.time)
    say(`${first.what} at ${first.time} comes first, but the solver took ${taken} at ${next.time}`)
}
