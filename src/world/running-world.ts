// One running world behind its interface. It names what the solver counts, changes units, and reports hits. All motion happens in solver/.
import type {
  Ahead,
  Answer,
  BallSize,
  BallState,
  CrowdWay,
  Crossing,
  Hit,
  LoadOptions,
  NewBall,
  OwnValues,
  World,
  Ball,
  Pose,
  PoseNow,
  SavedWorld,
  Sensor,
  Shape,
  Solid,
  PushedHit,
  WorldOptions,
} from '../base/api.ts'
import type { Mm, Seconds, Speed, XYZ } from '../base/units.ts'
import { heightsOf, type Wall } from './geometry.ts'
import { lookAhead } from './ahead.ts'
import { BallHits } from './ball-hits.ts'
import { Balls, STEEL_RADIUS, type Shown } from './balls.ts'
import {
  checkBall,
  checkBallHits,
  checkDrag,
  checkBends,
  checkChange,
  checkFields,
  checkGrounds,
  checkMover,
  checkNoLayer,
  checkObject,
  checkPlace,
  checkQuestion,
  checkRadius,
  checkSolid,
  checkState,
  checkSwitch,
  checkPull,
  checkVector,
  FARTHEST,
  keepsItsKind,
  shown,
} from './check.ts'
import { checkLayers, checkSaved } from './check-save.ts'
import { copyOfSolid, withExactDirection } from './copy.ts'
import { placeToGrow } from './growing.ts'
import { Sensors } from './sensors.ts'
import { LettingGo } from './letting-go.ts'
import { limits, REST_SPEED, STEP, STEPS_PER_SECOND } from '../base/limits.ts'
import { isNormal } from '../base/math.ts'
import { behavior, version } from '../base/version.ts'
import { no } from '../base/errors.ts'
import type { Movement } from './movement.ts'
import { Pushed, SAME_SIDE } from './pushed.ts'
import { carryOver, OLDEST, ONE_PRESS, type Press, type Saved } from './saved.ts'
import { NEAR, PlacedSolid, Solids } from './solids.ts'
import { NORMAL_BOUNCE, PASS } from '../solver/ask-game.ts'
import { Meetings } from '../solver/meetings.ts'
import { easeIn } from '../solver/push-limit.ts'
import { listAgain } from '../solver/grid.ts'
import { SHORTEST_PIECE } from '../solver/constants.ts'
import { boxMover, ROOM, wakeMover } from '../solver/near-movers.ts'
import { loadGame, saveGame } from '../solver/save.ts'
import { meeting } from '../solver/shape-touch.ts'
import { step } from '../solver/step.ts'
import { SolverWorld, type CrowdMaker, type CrowdSolver, type Mover, type Part } from '../solver/world.ts'
import { dot, lengthOf, plus, times } from '../base/vectors.ts'

const M = 0.001
/** Closer than this, a ball touches a solid. */
const TOUCHING: Mm = 0.5

/** In steps: what comes from here on belongs to the next step, see duePresses(). */
const END = 1 - ONE_PRESS

/** A press that can matter in this step, see duePresses(). call: its place in the order in which the game gave them. */
interface SoonPress extends Press {
  readonly call: number
  counts: boolean
  newer: SoonPress | undefined
}

/** The form of `SavedWorld`. */
const FORMAT = 6

/** Only the real thing and of this version, or the two would count in different ways. */
function crowdSolverOf(crowds: CrowdWay): CrowdSolver {
  const { version: own, make } = (crowds ?? {}) as Partial<CrowdMaker>
  if (own === version && make) return make()
  return no(
    'bad-input',
    'A world',
    own ? `its \`crowds\` are of version ${own}, and this is ${version}` : `its \`crowds\` is ${shown(crowds)}`,
    'give the one that `pinertia/crowds` exports, in the same version',
  )
}

/** What a goal may ask for: a little more than the limit, because sums are not exact. */
const MOST_SPEED: Speed = limits.solidSpeed * 1.001
/** The largest way of a step in three digits, for an error. Rounded up, it may be too much again, and half a percent less never is. */
function atMost(way: number): number {
  const near = Number(way.toPrecision(3))
  return near * limits.solidSpeed <= way * MOST_SPEED ? near : Number((way * 0.995).toPrecision(3))
}
const ELSEWHERE = 'put one of the two somewhere else before you load'
const FIX_NUMBERS = 'load the save from before this step, and report it: this is a fault of the engine'

/** A save shares nothing with the game that goes on. */
const copyOfPlaces = (places: Iterable<[string, Pose]>): [string, Pose][] =>
  Array.from(places, ([id, { at, angle }]) => [id, { at: [at[0], at[1]], angle }])

/**
 * A ball between a gate and a wall bounces many times in one step. The game hears of each side once, with the fastest hit.
 * Not of each solid: a slingshot knows its rubber from its plain sides only by `away`, so a faster hit on another side would hide its kick.
 */
function oncePerSide(hits: Hit[]): Hit[] {
  if (hits.length < 2) return hits
  const kept: Hit[] = []
  // The fastest first: so no slower hit can hide another one and then disappear itself.
  for (const hit of [...hits].sort((a, b) => b.speed - a.speed)) {
    const isSame = ({ ball, solid, away }: Hit): boolean =>
      ball === hit.ball && solid === hit.solid && dot(away, hit.away) > SAME_SIDE
    if (!kept.some(isSame)) kept.push(hit)
  }
  return kept
}

/** In most steps there is nothing to sort, and to ask for it takes longer than to look. */
const sorted = <T>(list: T[], order: (a: T, b: T) => number): T[] => (list.length < 2 ? list : list.sort(order))

/** By time, and at the same moment in the order of these lists. */
function inOne(...[hits, crossings, ballHits, pushedHits]: readonly World['events'][]): World['events'] {
  // Most steps have none, or one kind of them.
  return sorted([...hits!, ...crossings!, ...ballHits!, ...pushedHits!], byAfter)
}

/**
 * A part that comes less than this share of its way still waits: those are its first two steps after it had to stop, with 0.05 and 0.125 of its way, see
 * easeIn() in push-limit.ts. With the first one alone, a carried gate could go on like that for 12 seconds before it let its ball pass.
 */
const CREEPS = 0.2

export class RunningWorld implements World {
  hits: readonly Hit[] = []
  crossings: readonly Crossing[] = []
  pushedHits: readonly PushedHit[] = []
  ballHits: World['ballHits'] = []
  private allEvents: World['events'] | null = null
  strained: World['strained'] = null
  freed: World['freed'] = []
  private ownForce: World['force'] = null
  private seenGravity: XYZ = Object.freeze([0, 0, 0] as const)
  private readonly crowds: CrowdWay | undefined
  private readonly solver: SolverWorld
  private readonly show: ((ball: Ball) => Shown) | undefined
  private readonly solidList: Solids
  private readonly ballList: Balls
  private readonly pushed: Pushed
  private readonly sensors: Sensors
  private readonly metBalls: BallHits
  private readonly lettingGo: LettingGo
  /** Where solids shall be at the end of the next step. */
  private goals = new Map<string, number>()
  /** The same for 'carried' solids. */
  private places = new Map<string, Pose>()
  /** In the order in which the game gave them. */
  private presses: Press[] = []
  private readonly waited = new Set<string>()
  private newHits: Hit[] = []
  private newCrossings: Crossing[] = []
  /** Balls still have the `force` of the last step. */
  private pulls = false
  private newStrained: World['strained'] = null
  /** What the game is asked now: whose, and which of its functions. */
  private asked: readonly [who: string, name: string] | null = null
  /** Also after an error of the game stopped a step in the middle: then presses, goals, and hits are lost. */
  private isInStep = false
  /** Time in this step before the piece that the solver runs now. */
  private before: Seconds = 0
  /** For `debugLines`, which reads these fields from another file. */
  protected readonly version = version
  /** Only while somebody asks for `debugLines`: it looks at each step, and forgets the time before a load. */
  private notes: { add(isNew?: boolean): void } | null = null

  /** `show`: only for the inside of a 2D world, what its game sees of a ball. */
  constructor(options: WorldOptions, show?: (ball: Ball) => Shown) {
    this.show = show
    checkObject('A world', '"createWorld"', options)
    const { maxBalls = Infinity, gravity, crowds, ...others } = options
    checkFields('A world', 'createWorld', others)
    if (!(typeof maxBalls === 'number' && maxBalls >= 1))
      no('bad-input', 'A world', `it has room for ${maxBalls} balls`, 'use 1 or more for `maxBalls`, or leave it out')
    this.crowds = crowds
    this.solver = new SolverWorld(crowds === undefined ? null : crowdSolverOf(crowds))
    this.solidList = new Solids(this.solver)
    this.ballList = new Balls(this.solver, maxBalls, show)
    this.pushed = new Pushed(this.solver, this.solidList)
    this.sensors = new Sensors(this.solver, this.solidList, this.ballList)
    this.metBalls = new BallHits(this.ballList, TOUCHING)
    this.solver.onBallHit = (first, second, speed, x, y, z) =>
      this.metBalls.add(first, second, speed, this.before + this.solver.now, [x, y, z])
    this.lettingGo = new LettingGo(this.solidList, this.ballList, this.pushed, TOUCHING)
    this.solver.onHit = (part, ball, arrives, x, y, z) => {
      const placed = this.solidList.ofPart(part)
      if (!this.pushed.isOne(ball)) return this.answer(placed.obstacle, ball, arrives, x, y, z)
      this.pushed.hitPart(ball, placed, arrives, this.before + this.solver.now, [x, y, z])
      return NORMAL_BOUNCE
    }
    this.solver.onMeet = (first, second, arrives) => this.meet(first, second, arrives)
    if (gravity !== undefined) this.gravity = gravity
  }

  /** For a game, this is a 3D world. Only inside of a `RunningWorld2D`, it is true. */
  get is2D(): false {
    return !!this.show as false
  }
  set is2D(_: false) {
    keepsItsKind()
  }

  /** Two things met, and at least one of them is pushed. `meeting` points from the second to the first one. */
  private meet(first: number, second: number, arrives: Speed): number {
    const isShape = [this.pushed.isOne(first), this.pushed.isOne(second)]
    if (isShape[0] && isShape[1]) {
      this.pushed.hitOther(first, second, arrives, this.before + this.solver.now)
      return NORMAL_BOUNCE
    }
    const [ball, shape, way] = isShape[0] ? [second, first, -1] : [first, second, 1]
    return this.answer(this.pushed.at(shape).obstacle, ball, arrives, meeting.nx * way, meeting.ny * way, meeting.nz * way)
  }

  /** What a solid does with a ball that arrives. (x, y, z) points away from the solid. */
  private answer(solid: Solid, ball: number, arrives: Speed, x: number, y: number, z: number): number {
    // Most touches are soft and nobody hears of them, so they leave no garbage.
    return solid.decide || solid.kick || arrives > REST_SPEED ? this.decide(solid, ball, arrives, [x, y, z]) : NORMAL_BOUNCE
  }

  get events(): World['events'] {
    return (this.allEvents ??= inOne(this.hits, this.crossings, this.ballHits, this.pushedHits))
  }
  get balls(): readonly Ball[] {
    return this.ballList.forGame() as readonly Ball[]
  }
  get solids(): readonly (Solid | Sensor)[] {
    return this.solidList.forGame
  }
  /** Frozen, or `world.gravity[1] = -5` would change nothing without a word. The same list as long as it is right, so it makes no garbage. */
  get gravity(): XYZ {
    const { gravityX, gravityY, gravityZ } = this.solver
    const [x, y, z] = this.seenGravity
    if (x !== gravityX || y !== gravityY || z !== gravityZ)
      this.seenGravity = Object.freeze([gravityX, gravityY, gravityZ] as const)
    return this.seenGravity
  }
  set gravity(gravity: XYZ) {
    this.mayChange('gravity')
    checkVector('gravity', 'it', gravity)
    const [gravityX, gravityY, gravityZ] = gravity
    Object.assign(this.solver, { gravityX, gravityY, gravityZ })
  }
  get drag(): number {
    return this.solver.drag
  }
  set drag(drag: number) {
    this.mayChange('drag')
    checkDrag(drag)
    this.solver.drag = drag
  }
  get force(): World['force'] {
    return this.ownForce
  }
  set force(force: World['force']) {
    this.mayChange('force')
    if (force !== null && typeof force !== 'function')
      no('bad-input', 'force', `it is ${force}`, 'use a function, or null for none')
    this.ownForce = force
  }
  get ballBounce(): number {
    return this.solver.ballBounce
  }
  set ballBounce(share: number) {
    this.mayChange('ballBounce')
    checkBallHits('ballBounce', share)
    this.solver.ballBounce = share
  }
  get ballGrip(): number {
    return this.solver.ballFriction
  }
  set ballGrip(share: number) {
    this.mayChange('ballGrip')
    checkBallHits('ballGrip', share)
    this.solver.ballFriction = share
  }

  put(given: Solid | Sensor): void {
    this.mayChange('put')
    checkSolid(given, this.is2D)
    const solid = withExactDirection(copyOfSolid(given))
    const others = [...this.solidList.all].map((placed) => placed.solid).filter(({ id }) => id !== solid.id)
    checkGrounds(solid, others)
    checkBends(solid, others)
    const placed = new PlacedSolid(solid)
    if (placed.movement) checkMover(solid.id, placed.movement.mover)
    const inside = solid.sensor ? undefined : this.ballIn(placed)
    if (inside)
      no(
        'place-taken',
        solid.id,
        `ball ${inside.id} is in its place`,
        'take the ball away first, or put the solid there from the start and use `switch`, which returns false while a ball is there',
      )
    const parts = this.pushed.hasAny || solid.motion?.is === 'pushed' ? this.checkInWay(solid) : undefined
    if (this.solidList.has(solid.id)) this.remove(solid.id)
    this.enter(placed, parts)
  }

  /** Puts it there for a moment under another name, because only the solver knows how far two solids are apart. Returns its parts, which take time to build. */
  private checkInWay(solid: Solid | Sensor): Part[] {
    const trial = new PlacedSolid({ ...solid, id: '' })
    const [forget, balls] = [this.solidList.remember(), [...this.solver.balls]]
    this.enter(trial)
    const inWay = this.pushed.inWay(trial, solid.id)
    const parts = trial.partIds.map((id) => this.solver.parts[id]!)
    this.remove('')
    if (!inWay) return parts
    forget()
    Object.assign(this.solver, { balls, meetings: new Meetings(balls.length) })
    return no('place-taken', solid.id, `it starts inside of ${inWay.solid.id}`, 'move one of the two, or switch one off')
  }

  private enter(placed: PlacedSolid, parts?: Part[]): void {
    this.solidList.add(placed, parts)
    this.pushed.add(placed)
  }

  remove(id: string | number): void {
    if (typeof id === 'number') return this.removeBall(id)
    this.mayChange('remove')
    if (this.solidList.has(id)) this.pushed.remove(this.solidList.get(id))
    else if (/^\d+$/.test(id))
      no('unknown-id', id, 'this solid does not exist', `the id of a ball is a number, ${id} and not '${id}'`)
    this.solidList.remove(id)
    this.goals.delete(id)
    this.places.delete(id)
    this.waited.delete(id)
    this.lettingGo.forget(id)
    this.sensors.forget(id)
    this.presses = this.presses.filter((press) => press.id !== id)
  }

  switch(id: string, on: boolean): boolean {
    this.mayChange('switch')
    const placed = this.solidList.get(id)
    checkSwitch(id, 'its switch', on)
    if (on && !placed.on && !placed.solid.sensor && (this.ballIn(placed) || this.pushed.inWay(placed))) return false
    if (!on) {
      this.sensors.forget(id)
      this.lettingGo.forget(id)
    }
    this.solidList.switch(placed, on)
    this.pushed.switch(placed, on)
    return true
  }

  aim(id: string, q: number): void {
    this.mayChange('aim')
    const { solid, movement } = this.solidList.get(id)
    if (!movement || solid.motion?.is === 'hinge' || solid.motion?.is === 'carried')
      return no(
        'wrong-motion',
        id,
        'it cannot be aimed',
        "give it the motion 'turn' or 'slide', or use `power` for 'hinge' and `carry` for 'carried'",
      )
    if (!Number.isFinite(q)) no('bad-input', id, `it was aimed at ${q}`, 'use a normal number')
    const speed = (Math.abs(q * movement.scale - movement.mover.position) / STEP) * movement.lever
    const { solidSpeed } = limits
    if (speed > MOST_SPEED) {
      const most = (solidSpeed * STEP) / movement.lever / Math.abs(movement.scale)
      const unit = solid.motion?.is === 'slide' ? 'mm' : 'degrees'
      no(
        'too-fast',
        id,
        `it would move at ${speed.toFixed(1)} m/s to reach ${q} in one step`,
        `stay below ${solidSpeed} m/s: aim at most ${atMost(most)} ${unit} farther in each step. Always start from \`moved\`, because it waits for a ball in its way`,
      )
    }
    this.goals.set(id, q)
  }

  carry(id: string, to: Pose): void {
    this.mayChange('carry')
    const { movement, middle } = this.carriedSolid(id)
    checkPlace(id, to)
    const { mover, scale, lever } = movement!
    // The short way round, so that an angle may go from 180 to -180, as the direction to a ball does.
    const angle = to.angle + 360 * Math.round((mover.position / scale - to.angle) / 360)
    const straight = lengthOf([to.at[0] - middle[0], to.at[1] - middle[1], 0]) * M
    const speed = (straight + Math.abs(angle * scale - mover.position) * lever) / STEP
    const { solidSpeed } = limits
    if (speed > MOST_SPEED) {
      const most = solidSpeed * STEP
      no(
        'too-fast',
        id,
        `its farthest point would move at up to ${speed.toFixed(1)} m/s to be at ${to.at.map((side) => side.toFixed(1)).join(', ')} and ${to.angle.toFixed(1)} degrees in one step`,
        `stay below ${solidSpeed} m/s: in one step ${(most / M).toFixed(0)} mm without a turn, or ${atMost(most / lever / scale)} degrees without a way, and less with both. Always start from \`where\`, because it waits for a ball in its way`,
      )
    }
    this.places.set(id, { at: [to.at[0], to.at[1]], angle })
  }

  where(id: string): PoseNow {
    const placed = this.roamingSolid(id)
    if (placed.body) return this.pushed.where(placed)
    const { waiting, middleVx, middleVy } = placed.movement!.mover
    return { at: placed.middle, angle: placed.q, velocity: waiting ? [0, 0] : [middleVx, middleVy] }
  }

  pull(id: string, by: XYZ): void {
    this.mayChange('pull')
    const placed = this.pushedSolid(id)
    checkPull(id, by)
    this.pushed.pull(placed, by)
  }

  jump(id: string, to: Pose): void {
    this.mayChange('jump')
    const placed = this.roamingSolid(id)
    checkPlace(id, to)
    if (placed.on) no('not-off', id, 'it jumps while balls can touch it', 'switch it off first, and on again after the jump')
    if (placed.body) {
      if (to.angle !== 0)
        no('bad-input', id, `it was turned by ${to.angle} degrees`, 'use the angle 0, because a pushed solid never turns')
      this.pushed.checkWithin(placed, to.at)
      return this.pushed.jump(placed, to.at)
    }
    const { mover, scale } = placed.movement!
    Object.assign(mover, { ox: to.at[0] * M, oy: to.at[1] * M, position: to.angle * scale })
    mover.tight.isRight = false
    boxMover(this.solver, mover, ROOM)
    this.places.delete(id)
  }

  isOn(id: string): boolean {
    return this.solidList.get(id).on
  }

  power(id: string, on: boolean, after: Seconds = 0): void {
    this.mayChange('power')
    this.coilOf(id)
    checkSwitch(id, 'its coil', on)
    if (!(isNormal(after) && after >= 0)) no('bad-input', id, `the press comes after ${after} s`, 'use 0 or more')
    // It waits in steps, because to take 1 from a number above 1 is exact, for the first million years.
    this.presses.push({ id, on, after: after * STEPS_PER_SECOND })
  }

  isPowered(id: string): boolean {
    return this.coilOf(id).on
  }

  private coilOf(id: string): Mover {
    const { solid, movement } = this.solidList.get(id)
    if (solid.motion?.is !== 'hinge' || !solid.motion.tipSpeed)
      no('wrong-motion', id, 'it has no coil', "give it the motion 'hinge' with a tipSpeed")
    return movement!.mover
  }

  moved(id: string): number {
    return this.movingSolid(id).q
  }

  blocked(id: string): boolean {
    return this.waited.has(this.movingSolid(id).solid.id)
  }

  ball(id: number): Ball | null {
    if (typeof id !== 'number') no('bad-input', `Ball ${id}`, 'its id is no number', 'use the number that `add` returned')
    return this.ballList.one(id) as Ball | null
  }

  add(ball: NewBall): number {
    this.mayChange('add')
    checkBall('A new ball', ball)
    this.checkFree('A new ball', ball.at, ball.radius ?? STEEL_RADIUS, ball)
    return this.ballList.add(ball)
  }

  place(ball: number, to: BallState): void {
    this.mayChange('place')
    const { radius } = this.ballList.get(ball)
    checkState(`Ball ${ball}`, 'place', to)
    this.checkFree(`Ball ${ball}`, to.at, radius, ball)
    this.ballList.put(ball, to, this.stillPasses(ball, to.at, radius))
  }

  /** The solids that let this ball pass, and that it would be in at this place, too. */
  private stillPasses(ball: number, at: XYZ, radius: Mm): number[] {
    const passes = this.ballList.passedBy(ball)
    if (passes.length === 0) return []
    const isIn = (placed: PlacedSolid): boolean => passes.includes(placed.number) && placed.gap(at) - radius < -NEAR
    return [...this.solidList.all].filter(isIn).map(({ number }) => number)
  }

  push(what: number | string, by: XYZ): void {
    this.mayChange('push')
    if (typeof what === 'string') return this.pushSolid(what, by)
    const ball = what
    checkVector(`Ball ${ball}`, 'the push', by)
    this.ballList.push(ball, by)
    this.ballList.look()
  }

  private pushSolid(id: string, by: XYZ): void {
    const placed = this.pushedSolid(id)
    checkVector(id, 'the push', by)
    this.pushed.push(placed, by)
  }

  change(ball: number, to: BallSize & OwnValues): boolean {
    return this.changeAt(ball, to)
  }

  /** `z`: the height of another layer, to which the ball goes together with all other changes, see RunningWorld2D. */
  private changeAt(ball: number, to: BallSize & OwnValues, z?: Mm): boolean {
    this.mayChange('change')
    checkChange(`Ball ${ball}`, to)
    const now = this.ballList.get(ball)
    const { radius = now.radius, mass = now.mass, tag = now.tag, ignores = now.ignores } = to
    const rises = z !== undefined && z !== now.z
    const from: XYZ = [now.x, now.y, rises ? z : now.z]
    if (rises && this.room(from, Math.min(radius, now.radius), ball) < -NEAR) return false
    const at = this.placeFor(ball, now, radius, from)
    if (!at) return false
    // On another layer it goes through whom it will ignore, and here through whom it ignores now.
    const isNear = rises || radius > now.radius
    if (isNear && this.ballList.inPlace(at, radius, NEAR, rises ? { tag, ignores } : ball)) return false
    if (rises) this.ballList.rise(ball, z)
    if (to.radius !== undefined || to.mass !== undefined) this.ballList.resize(ball, radius, mass, at)
    this.ballList.setOwn(ball, to)
    return true
  }

  /** Where a ball with this new radius can be if it was here, or null. Other balls do not count. */
  private placeFor(ball: number, now: Ball, radius: Mm, at: XYZ): XYZ | null {
    if (!(radius > now.radius)) return at
    if (this.ballList.passedBy(ball).length > 0) return null
    return this.roomToGrow(at, now.radius, radius, () => false)
  }

  /** `at` itself if it is free, or the nearest free place for a ball that grows there. Balls do not count. */
  private roomToGrow(at: XYZ, from: Mm, radius: Mm, except: (placed: PlacedSolid) => boolean): XYZ | null {
    if (this.solidList.room(at, except) - radius >= -NEAR) return at
    if (!(radius > from)) return null
    const others = [...this.solidList.all].filter((placed) => placed.isObstacle && !except(placed))
    return placeToGrow(
      at,
      from,
      radius,
      NEAR,
      others.map((placed) => placed.gaps()),
    )
  }

  hold(ball: number, on: boolean): boolean {
    this.mayChange('hold')
    const { held, x, y, z, radius } = this.ballList.get(ball)
    checkSwitch(`Ball ${ball}`, 'its hold', on)
    if (on === held) return true
    if (!on) {
      if (this.room([x, y, z], radius, ball) < -NEAR || this.ballList.inPlace([x, y, z], radius, NEAR, ball)) return false
    }
    this.ballList.hold(ball, on)
    return true
  }

  private removeBall(ball: number): void {
    this.mayChange('remove')
    this.ballList.take(ball)
    this.sensors.forgetBall(ball)
  }

  isFree(at: XYZ, radius: Mm, ball?: number): boolean {
    checkQuestion('isFree', at, radius, ball)
    return this.room(at, radius, ball) >= -NEAR && !this.ballList.inPlace(at, radius, NEAR, ball)
  }

  room(at: XYZ, radius: Mm, ball?: number): Mm {
    checkQuestion('room', at, radius, ball)
    const passes = ball === undefined ? [] : this.ballList.passedBy(ball)
    return this.solidList.room(at, (placed) => passes.includes(placed.number) || this.isElsewhere(placed, at[2])) - radius
  }

  /** Is it only on other layers of a 2D world than this height? Far above or below, it would still count as near something. */
  private isElsewhere({ solid }: PlacedSolid, z: Mm): boolean {
    const isAt = (shape: Shape): boolean => {
      const [low, high] = heightsOf(shape as Wall)
      return low < z && z < high
    }
    return this.is2D && !solid.shapes.some(isAt)
  }

  ahead(from: XYZ, by: XYZ, radius: Mm, ball?: number): Ahead | null {
    const who = 'ahead'
    checkVector(who, 'the start', from)
    checkNoLayer(who, ball)
    checkVector(who, 'the way', by)
    // Of a layer, the height is no way that somebody goes.
    if (![from, by].flatMap((one) => (this.is2D ? one.slice(0, 2) : one)).every((x) => Math.abs(x) <= FARTHEST))
      no('bad-input', who, 'it is farther than 1,000 km', 'lengths are in mm')
    checkRadius(who, radius)
    const passes = ball === undefined ? [] : this.ballList.passedBy(ball)
    return lookAhead(this.solver, this.solidList, this.ballList, from, by, radius, passes, ball)
  }

  fit(at: XYZ, radius: Mm, from: Mm = radius, except: readonly string[] = []): XYZ | null {
    const who = 'fit'
    checkVector(who, 'the place', at)
    checkRadius(who, radius)
    checkNoLayer(who, from)
    checkRadius(who, from)
    if (!Array.isArray(except)) no('bad-input', who, '`except` is not a list of solids', "give a list such as ['gate']")
    for (const id of except) this.solidList.get(id)
    // A copy, because the answer may be this place itself.
    return this.roomToGrow([...at], from, radius, ({ solid }) => solid.motion !== undefined || except.includes(solid.id))
  }

  touching(ball: number): readonly string[] {
    const { held, x, y, z, radius } = this.ballList.get(ball)
    if (held) return []
    const passes = this.ballList.passedBy(ball)
    const at: XYZ = [x, y, z]
    const touches = (placed: PlacedSolid): boolean =>
      placed.isObstacle &&
      !placed.isFar(at, radius + TOUCHING) &&
      !passes.includes(placed.number) &&
      placed.gap(at) - radius < TOUCHING
    return [...this.solidList.all].filter(touches).map((placed) => placed.solid.id)
  }

  step(seconds?: never): void {
    if (seconds !== undefined)
      no(
        'bad-input',
        'step',
        `it got ${seconds}, and it takes no time`,
        `call \`step()\` ${STEPS_PER_SECOND} times for each second of play: it always goes on by 1/${STEPS_PER_SECOND} s`,
      )
    this.mayChange('step')
    this.isWhole()
    this.isInStep = true
    // A rule that reads the last hits would answer in another way after a load, because a save does not hold them.
    this.forgetHits()
    this.newHits = []
    this.newCrossings = []
    this.newStrained = null
    // Loading and jam filtering can hide the last pair from the public hit lists.
    this.pushed.start()
    this.metBalls.start()
    const hasPushed = this.pushed.hasAny
    const canMeet = this.solver.balls.length > 1
    const wereJammed = this.ballList.jammed()
    const isJammed = wereJammed.length > 0
    const jammed = isJammed ? wereJammed.map((id) => ({ ball: this.ballList.get(id), at: this.touching(id) })) : []
    const jammedPairs = isJammed ? this.metBalls.jammedPairs(wereJammed) : []
    this.driveSolids()
    if (this.force || this.pulls) this.applyForce()
    this.runWithPresses()
    this.seeWhoWaited()
    if (this.newHits.length > 1) this.newHits = oncePerSide(this.newHits)
    if (jammed.length > 0) this.silence(jammed)
    if (this.waited.size > 0 || this.lettingGo.isWaiting || this.freed.length > 0) this.freed = this.lettingGo.look(this.waited)
    this.strained = this.newStrained
    this.hits = this.newHits.length > 1 ? this.newHits.sort(byTime) : this.newHits
    this.crossings = this.newCrossings.length > 1 ? this.newCrossings.sort(byTime) : this.newCrossings
    if (canMeet) this.ballHits = this.metBalls.finish(jammedPairs)
    if (hasPushed)
      this.pushedHits = sorted(
        this.pushed.hits(),
        (a, b) => a.after - b.after || compare(a.solid, b.solid) || compare(a.other, b.other),
      )
    this.allEvents = null
    this.ballList.look()
    this.checkNumbers()
    if (hasPushed) this.pushed.finish()
    this.isInStep = false
    this.notes?.add()
  }

  save(): SavedWorld {
    this.mayChange('save')
    this.isWhole()
    return {
      behavior,
      format: FORMAT,
      ...(this.is2D ? { is2D: true } : {}),
      ...(this.crowds && { crowds: true }),
      data: this.now(),
    }
  }

  private now(): Saved {
    return {
      solids: this.solidList.save(),
      engine: saveGame(this.solver),
      balls: this.ballList.save(),
      off: [...this.solidList.all].filter((placed) => !placed.on).map((placed) => placed.solid.id),
      sensors: this.sensors.save(),
      goals: [...this.goals],
      places: copyOfPlaces(this.places),
      presses: this.presses.map((press) => ({ ...press })),
      waits: this.lettingGo.save(),
      pushed: this.pushed.save(),
    }
  }

  load(saved: SavedWorld, options: LoadOptions = {}): void {
    this.mayChange('load')
    checkFields('This load', 'load', options)
    const who = 'This saved game'
    if (!saved) no('wrong-save', who, `it is ${saved}`, 'look whether there is one before you load it')
    if (typeof saved === 'string') no('wrong-save', who, 'it is a text', 'load(JSON.parse(text))')
    if (saved.behavior !== behavior) {
      no(
        'wrong-save',
        who,
        `it is from behavior ${saved.behavior}, and this is behavior ${behavior}`,
        'load it with the version that saved it',
      )
    }
    if (saved.is2D !== undefined && saved.is2D !== true)
      no('wrong-save', who, `its \`is2D\` is ${shown(saved.is2D)}`, 'load it as `save` gave it')
    if (!saved.is2D !== !this.is2D) {
      const [own, other] = this.is2D ? ['2D', '3D'] : ['3D', '2D']
      no('wrong-save', who, `it is from a ${other} world, and this one is ${own}`, 'load it into a world of its own kind')
    }
    if (saved.crowds !== undefined && saved.crowds !== true)
      no('wrong-save', who, `its \`crowds\` is ${shown(saved.crowds)}`, 'load it as `save` gave it')
    if (!saved.crowds !== !this.crowds) {
      const [own, other] = this.crowds ? ['with', 'without'] : ['without', 'with']
      no(
        'wrong-save',
        who,
        `it is from a world ${other} \`crowds\`, and this one is ${own} them`,
        `load it into a world ${other} them: \`createWorld(${this.crowds ? '' : '{ crowds }'})\``,
      )
    }
    if (saved.format !== FORMAT)
      no(
        'wrong-save',
        who,
        `its format is ${shown(saved.format)}, and this is format ${FORMAT}`,
        'load it with the version that saved it',
      )
    const data = (saved.data ?? {}) as Saved
    checkSaved(data)
    if (this.is2D) checkLayers(data)
    this.ballList.checkCount(who, data.balls.names, 0)
    const changed = this.solidList.changed(data.solids)
    if (changed.size > 0) {
      if (options.solidsMayDiffer) return this.loadChanged(saved, data, [...changed.keys()])
      const [[id, what]] = changed as unknown as [[string, string]]
      no(
        'wrong-save',
        who,
        `the solid ${id} ${what}`,
        'use the solids of the save, or `{ solidsMayDiffer: true }` to go on in a table that you have changed',
      )
    }
    this.pushed.check(data.solids, data.pushed, data.engine)
    loadGame(this.solver, data.engine, () => this.solidList.arrange(data.solids))
    this.pushed.load(data.pushed)
    listAgain(this.solver)
    this.goals = new Map(data.goals)
    this.places = new Map(copyOfPlaces(data.places))
    this.presses = data.presses.map((press) => ({ ...press }))
    this.sensors.load(data.sensors)
    this.lettingGo.load(data.waits)
    this.solidList.switchAll((id) => !data.off.includes(id))
    this.forgetHits()
    this.ballList.load(data.balls)
    // A game asks for it between two steps, so it must hear the same as before the save.
    this.seeWhoWaited()
    this.pulls = true
    this.isInStep = false
    this.notes?.add(true)
  }

  private seeWhoWaited(): void {
    for (const { timesBlocked, slowed, parts, speed, middleVx, middleVy } of this.solver.awake)
      if ((timesBlocked > 0 || (slowed < CREEPS && (speed || middleVx || middleVy))) && parts.length > 0)
        this.waited.add(this.solidList.ofPart(parts[0]!).solid.id)
    if (this.pushed.hasAny) for (const { solid } of this.pushed.squeezed()) this.waited.add(solid.id)
  }

  private forgetHits(): void {
    if (this.waited.size > 0) this.waited.clear()
    this.hits = []
    this.crossings = []
    this.pushedHits = []
    this.ballHits = []
    this.allEvents = null
    this.freed = []
    this.strained = null
  }

  private loadChanged(saved: SavedWorld, data: Saved, changed: readonly string[]): void {
    // First in another world, because this one must stay as it is if something does not fit.
    const trial = new RunningWorld({ maxBalls: this.ballList.most, crowds: this.crowds }, this.show)
    for (const { solid } of this.solidList.all) trial.enter(new PlacedSolid(solid))
    trial.load({ ...saved, data: carryOver(data, this.now(), this.solidList) })
    trial.checkChanged(changed)
    this.load(trial.save())
  }

  /** An error if one of these solids cannot be where the save has it. A goal that is too far for its new form does not count. */
  private checkChanged(changed: readonly string[]): void {
    const isThere = [...this.solidList.all].filter(({ solid }) => changed.includes(solid.id))
    for (const placed of isThere) {
      const { id } = placed.solid
      if (this.speedToGoal(placed) > MOST_SPEED) {
        this.goals.delete(id)
        this.places.delete(id)
      }
      if (placed.body) this.pushed.checkWithin(placed, placed.middle, NEAR)
      const inWay = placed.on && this.pushed.inWay(placed)
      if (inWay) no('place-taken', id, `it is inside of ${inWay.solid.id} now`, ELSEWHERE)
    }
    for (const { id, held, x, y, z } of this.ballList.seen) {
      const passes = this.ballList.passedBy(id)
      const inside = isThere.find((placed) => placed.isObstacle && !passes.includes(placed.number) && placed.gap([x, y, z]) < 0)
      if (!held && inside)
        no(
          'place-taken',
          inside.solid.id,
          `the middle of ball ${id} is in its place now, so nobody knows on which side the ball belongs`,
          ELSEWHERE,
        )
    }
  }

  /** So fast must the farthest point of this solid be to reach its goal in one step. */
  private speedToGoal({ solid: { id }, movement, middle }: PlacedSolid): Speed {
    if (!movement) return 0
    const { mover, scale, lever } = movement
    const { at = middle, angle = this.goals.get(id) } = this.places.get(id) ?? {}
    const straight = lengthOf([at[0] - middle[0], at[1] - middle[1], 0]) * M
    return angle === undefined ? 0 : (straight + Math.abs(angle * scale - mover.position) * lever) / STEP
  }

  private driveSolids(): void {
    const { awake } = this.solver
    let stillAwake = 0
    for (const mover of awake) {
      if (mover.drivenByCode) {
        const { speed, middleVx, middleVy, timesBlocked, slowed } = mover
        // One that moved or waited needs one more look, which clears what is left of that.
        if (!(speed || middleVx || middleVy || timesBlocked || slowed < 1)) continue
        mover.speed = mover.middleVx = mover.middleVy = 0
      }
      mover.timesBlocked = 0
      awake[stillAwake++] = mover
    }
    while (awake.length > stillAwake) awake.pop()
    // A look into an empty map leaves garbage, too.
    if (this.goals.size > 0) {
      for (const [id, goal] of this.goals) {
        const { mover, scale } = this.led(id)
        mover.speed = (goal * scale - mover.position) / STEP
      }
      this.goals.clear()
    }
    if (this.places.size > 0) {
      for (const [id, { at, angle }] of this.places) {
        const { mover, scale } = this.led(id)
        mover.speed = (angle * scale - mover.position) / STEP
        mover.middleVx = (at[0] * M - mover.ox) / STEP
        mover.middleVy = (at[1] * M - mover.oy) / STEP
      }
      this.places.clear()
    }
    for (const mover of awake) easeIn(this.solver, mover.id)
  }

  /** The movement of a solid that the game moves in this step. */
  private led(id: string): Movement {
    const { movement, moverId } = this.solidList.get(id)
    wakeMover(this.solver, moverId)
    return movement!
  }

  private applyForce(): void {
    this.pulls = this.force !== null
    for (const ball of this.ballList.shown) {
      const pull = ball.held || !this.force ? null : this.ask('The world', 'force', () => this.force!(ball as Ball))
      if (pull !== null) checkVector('force', `its answer for ball ${ball.id}`, pull, 'bad-answer')
      this.ballList.pull(ball.id, pull ?? [0, 0, 0])
    }
  }

  /** Runs one step. It stops at each moment when a coil changes, so that a press keeps its exact time. */
  private runWithPresses(): void {
    this.before = 0
    if (this.presses.length === 0) return this.runUntil(STEP)
    for (const { id, on, after } of this.duePresses()) {
      const { mover } = this.solidList.get(id).movement!
      // A press that changes nothing, such as the key repeat of a keyboard, would change the last digits of all balls.
      if (mover.on === on) continue
      this.runUntil(Math.max(0, after) * STEP)
      mover.on = on
    }
    this.runUntil(STEP)
  }

  /**
   * The presses of this step, in the order of their times. Times that a game gives in different steps for one moment differ by rounding. So a press does not
   * count if the game has given another one for the same flipper and the same moment after it. Else a flipper could stay up. What comes so late in a step that
   * a call after the step could still be for its moment waits for the next step. And one that has come stays in the list while it can still replace another.
   */
  private duePresses(): Press[] {
    const { presses } = this
    const soon: SoonPress[] = []
    this.presses = []
    presses.forEach(({ id, on, after }, call) => {
      if (after < 1) soon.push({ id, on, after, call, counts: after >= END - 1 && after < END, newer: undefined })
      if (after >= OLDEST) this.presses.push({ id, on, after: after - 1 })
    })
    // In the order of their times, `newer` leads from each press to the nearest one before it that the game gave after it, and so on. So the nearest newer
    // press to each side is found in one pass. If that is too far away, all other newer ones are, too.
    const last = new Map<string, SoonPress>()
    for (const press of soon.sort(byAfter)) {
      let one = last.get(press.id)
      for (; one && one.call < press.call; one = one.newer) if (press.after - one.after <= ONE_PRESS) one.counts = false
      if (one && press.after - one.after <= ONE_PRESS) press.counts = false
      press.newer = one
      last.set(press.id, press)
    }
    return soon.filter(({ counts }) => counts)
  }

  private runUntil(time: Seconds): void {
    if (time - this.before <= SHORTEST_PIECE) return
    const lasts = time - this.before
    const hasSensors = this.solidList.sensors.length > 0 || this.solver.recordWays
    if (hasSensors) this.sensors.start()
    step(this.solver, lasts)
    const { strained } = this.solver
    if (strained) {
      const at = times([strained.x, strained.y, strained.z], 1 / M)
      this.newStrained ??= this.pushed.isOne(strained.ball) ? { at } : { ball: this.ballList.at(strained.ball).id, at }
    }
    if (hasSensors) this.sensors.finish(this.before, lasts, this.newCrossings)
    this.before = time
  }

  /** Everything that comes in is checked, so this is a fault of the engine. Without this, the ball would silently stand still. */
  private checkNumbers(): void {
    for (const mover of this.solver.awake) {
      if (Number.isFinite(mover.position + mover.speed + mover.ox + mover.oy)) continue
      const broken = [...this.solidList.all].find(({ movement }) => movement?.mover === mover)!
      no('lost-number', broken.solid.id, 'its place or speed is not a number after this step', FIX_NUMBERS)
    }
    const lost = this.pushed.hasAny ? this.pushed.broken() : undefined
    if (lost?.isPulled)
      no('lost-number', lost.solid.id, 'it was pulled so hard that its place or speed is no number any more', 'pull less')
    if (lost) no('lost-number', lost.solid.id, 'its place or speed is not a number after this step', FIX_NUMBERS)
    const ball = this.ballList.broken()
    if (!ball) return
    const met = new Set([...this.hits, ...this.crossings].filter((one) => one.ball === ball.id).map((one) => one.solid))
    const where = met.size > 0 ? `in which it met ${[...met].join(', ')}` : 'in which it hit nothing'
    no('lost-number', `Ball ${ball.id}`, `its place, speed, or spin is not a number after this step, ${where}`, FIX_NUMBERS)
  }

  /**
   * In the middle of a step, the solver knows ways and times that a change would make wrong: balls would go through walls. And a save
   * would miss what the step has begun.
   */
  private mayChange(call: string): void {
    if (!this.asked) return
    const [who, name] = this.asked
    no(
      'change-in-step',
      who,
      `its \`${name}\` calls \`${call}\` in the middle of a step`,
      'only ask and answer there, and call it after `step`',
    )
  }

  private isWhole(): void {
    if (this.isInStep)
      no(
        'unfinished-step',
        'The world',
        'an error stopped its last step in the middle',
        '`load` a saved game, or open a new world',
      )
  }

  private ask<T>(who: string, name: string, question: () => T): T {
    this.asked = [who, name]
    try {
      return question()
    } finally {
      this.asked = null
    }
  }

  /** The solver asks this at the exact moment of a hit. */
  private decide(solid: Solid, place: number, speed: number, away: XYZ): number {
    const ball = this.ballList.at(place)
    const hit: Hit = {
      what: 'hit',
      ball: ball.id,
      solid: solid.id,
      speed,
      after: this.before + this.solver.now,
      place: plus([ball.x, ball.y, ball.z], away, -ball.radius),
      away,
    }
    this.ballList.haveMoved()
    const { decide, kick } = solid
    const answer = decide ? this.ask(solid.id, 'decide', () => solid.decide!(hit, ball)) : kicked(kick, speed)
    const out = answer === 'pass' ? PASS : answer === 'bounce' ? NORMAL_BOUNCE : answer
    // Plain JavaScript may answer `true` or '3', which would count as a number.
    if (answer !== 'pass' && answer !== 'bounce' && !(isNormal(answer) && answer >= 0))
      no('bad-answer', solid.id, `decide answered ${answer}`, "answer 'bounce', 'pass', or a speed from 0 on in m/s")
    // A ball that lies there can be kicked away. An answer that leaves it at rest comes in each step, and is as silent as the touch.
    if (answer === 'pass') this.newCrossings.push({ ...hit, what: 'pass' })
    else if (speed > REST_SPEED || out > REST_SPEED) this.newHits.push(hit)
    return out
  }

  /**
   * A ball that could not move in the last step, and cannot in this one, is squeezed. It meets nothing new, except on a side that it
   * did not touch before: then it came free in between.
   */
  private silence(before: readonly { ball: Ball; at: readonly string[] }[]): void {
    const now = this.ballList.jammed()
    const touched = ({ x, y, z, radius }: Ball, { place, away }: Hit): boolean =>
      dot([x, y, z], away) - dot(place, away) - radius < TOUCHING
    const isOld = (hit: Hit): boolean =>
      now.includes(hit.ball) &&
      before.some(({ ball, at }) => ball.id === hit.ball && at.includes(hit.solid) && touched(ball, hit))
    this.newHits = this.newHits.filter((hit) => !isOld(hit))
  }

  private movingSolid(id: string): PlacedSolid {
    const placed = this.solidList.get(id)
    if (!placed.solid.motion) no('wrong-motion', id, 'it does not move', 'give it a motion')
    return placed
  }

  private carriedSolid(id: string): PlacedSolid {
    const placed = this.solidList.get(id)
    if (placed.solid.motion?.is !== 'carried') no('wrong-motion', id, 'it is not carried', "give it the motion 'carried'")
    return placed
  }

  private pushedSolid(id: string): PlacedSolid {
    const placed = this.solidList.get(id)
    if (!placed.body) no('wrong-motion', id, 'nothing can push or pull it', "give it the motion 'pushed'")
    return placed
  }

  /** It has a middle that goes anywhere. */
  private roamingSolid(id: string): PlacedSolid {
    const placed = this.solidList.get(id)
    if (!placed.body && placed.solid.motion?.is !== 'carried')
      no(
        'wrong-motion',
        id,
        'it has no middle that goes anywhere',
        "ask `moved` how far it is, or give it the motion 'carried' or 'pushed'",
      )
    return placed
  }

  /** A ball that the game holds is only in the way of a pushed solid. All others leave it alone, and it is let go when there is room. */
  private ballIn(placed: PlacedSolid): Ball | undefined {
    const isPushed = placed.solid.motion?.is === 'pushed'
    return this.ballList.seen.find(({ held, x, y, z, radius }) => (isPushed || !held) && placed.gap([x, y, z]) - radius < -NEAR)
  }

  private checkFree(who: string, at: XYZ, radius: Mm, but: number | NewBall): void {
    const near = NEAR
    const ball = typeof but === 'number' ? but : undefined
    if (this.room(at, radius, ball) >= -near) {
      const other = this.ballList.inPlace(at, radius, near, but)
      if (other)
        no(
          'place-taken',
          who,
          `it cannot be at ${this.told(at)}, because ball ${other.id} is there`,
          'wait until the place is free, see `isFree`',
        )
      return
    }
    const passes = ball === undefined ? [] : this.ballList.passedBy(ball)
    const [name] = [...this.solidList.all].filter(
      (placed) => placed.isObstacle && !passes.includes(placed.number) && placed.gap(at) - radius < -near,
    )
    no(
      'place-taken',
      who,
      `it cannot be at ${this.told(at)}, because ${name!.solid.id} is there`,
      'choose a free place, see `room`',
    )
  }

  /** A place in an error. */
  private told(at: XYZ): string {
    return at.slice(0, this.is2D ? 2 : 3).join(', ')
  }
}

/** The answer of a solid with a `kick`, which is that of a `decide`, or none. */
function kicked(kick: Solid['kick'], speed: Speed): Answer {
  if (kick === undefined) return 'bounce'
  const { speed: out, above = REST_SPEED } = typeof kick === 'object' ? kick : { speed: kick }
  return speed > above ? out : 'bounce'
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
const byAfter = (a: Pick<Press, 'after'>, b: Pick<Press, 'after'>): number => a.after - b.after
type OfBall = Pick<Hit, 'after' | 'solid' | 'ball'>
const byTime = (a: OfBall, b: OfBall): number => a.after - b.after || compare(a.solid, b.solid) || a.ball - b.ball
