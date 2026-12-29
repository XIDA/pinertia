// The data of a running world. No behavior here, except for making empty objects.
// Balls, parts, and movers are named by their place in the lists of SolverWorld ("id"). -1 means "none".

import { REST_SPEED, STEP } from '../base/limits.ts'
import type { CrowdWay } from '../base/api.ts'
import type { XY } from '../base/units.ts'
import { BALL_BOUNCE, BALL_FRICTION, FAR } from './constants.ts'
import { Meetings } from './meetings.ts'
import type { Outline } from './outline.ts'

export type PartKind = 'triangle' | 'flipper' | 'cylinder' | 'ring' | 'wire' | 'line'

/** solid: balls bounce off. off: not there, for example an open trap door. fence: there only for the shape with the same owner. */
export type PartRole = 'solid' | 'off' | 'fence'

/** Which side of a cylinder is a wall. hollow: only the inside. outside: only the outside. solid: a full post, only while wayToLeave() looks. */
export type CylinderSide = 'solid' | 'hollow' | 'outside'

/**
 * A place and three axes of length 1. The first letter is the axis, the second its direction in the world:
 * xy is how far the x axis points to world y.
 */
export class Frame {
  ox = 0
  oy = 0
  oz = 0
  xx = 1
  xy = 0
  xz = 0
  yx = 0
  yy = 1
  yz = 0
  zx = 0
  zy = 0
  zz = 1
}

/** An area with another brake. The corners of its outline in meters, x and y, one after the other. It has no dent. */
export interface Ground {
  readonly corners: readonly number[]
  readonly brake: number
  /** Undefined: as on the floor under it. */
  readonly spinBrake?: number | undefined
}
export const NO_GROUNDS: readonly Ground[] = []

const NO_NEIGHBORS: Part['beside'] = []

/** What a filled solid covers in the world while its mover is at 0. */
export interface Area {
  readonly corners: readonly XY[]
  readonly low: number
  readonly high: number
}

/** One simple shape. shapes.ts explains the sizes that each kind uses; the others stay 0. */
export class Part extends Frame {
  kind: PartKind = 'triangle'
  role: PartRole = 'solid'
  /** Hollow or round wall: the ball follows it in short straight pieces. */
  curved = false
  /** The mover that carries this part, or -1 for a fixed part. The frame of a carried part is seen from its mover. */
  mover = -1

  bounce = 0.5
  /** Rubber gives back less of a fast hit, see base/rubber.ts. 0: the same share at each speed. */
  loss = 0
  friction = 0.2
  /** Share of the push that makes a rolling ball slower, see brake.ts. */
  brake = 0
  /** The same for a ball that turns on the spot. */
  spinBrake = 0
  /** Areas of a flat part that have another brake. Not saved: the solids lay them again. */
  grounds: readonly Ground[] = NO_GROUNDS
  /** True: SolverWorld.onHit decides at the moment of the hit, see ask-game.ts. */
  asksGame = false
  /** Parts with the same number belong together: a ball that may pass one of them may pass all. */
  owner = -1

  radius = 0
  tipRadius = 0
  wireRadius = 0
  innerRadius = 0
  outerRadius = 0
  length = 0
  halfZ = 0
  low = 0
  high = 0
  /** Round parts: cosine of half of their angle. -1 is a full circle. The middle of the arc lies on the x axis. */
  cosHalfAngle = -1
  side: CylinderSide = 'hollow'
  /** Only of a bend of a road, and else 0: half of its angle. No shape that balls push can touch it. */
  halfAngle = 0
  /** So far does a bend go along its axis with each radian, see twisted.ts. */
  rise = 0
  /** The same for the two edges of a cylinder. `low` and `high` count in the middle of its angle. */
  lowRise = 0
  highRise = 0
  /** Triangle: the squares of the lengths of its two sides. */
  sideXX = 0
  sideYY = 0
  /** Triangle: the scalar product of a place in it with these says how many of each side lead there. */
  shareXx = 0
  shareXy = 0
  shareXz = 0
  shareYx = 0
  shareYy = 0
  shareYz = 0
  /**
   * Where neighbors go on. Triangle: the ways along them, for its three edges (into the face of each neighbor, square to the edge) and its three corners
   * (along the edges of each neighbor). Line and bar: the same for the line itself, its start, and its end. Three numbers each. See howFarBeside() in
   * shapes.ts, and seams.ts for the building.
   */
  beside: readonly (readonly number[])[] = NO_NEIGHBORS

  minX = 0
  minY = 0
  minZ = 0
  maxX = 0
  maxY = 0
  maxZ = 0
  /** It lies between these heights along the z axis of its mover, and stays there while it turns. Exact, unlike the box. */
  layerLow = 0
  layerHigh = 0

  /** Of each side of a filled solid: its area. A ball that may pass is not out while it is in there. */
  filled: Area | null = null

  /** Used by the grid, so that a part in several cells is listed once. */
  lastSearch = 0
}

/** turn: around the z axis of the frame. slide: along the x axis. */
export type MoverKind = 'turn' | 'slide'

/** How far a box goes along one axis. */
export interface Side {
  readonly middle: number
  readonly half: number
}
const NO_SIDE: Side = { middle: 0, half: 0 }

/** Something that moves and carries parts: flipper, gate, spinner, lift. It has one way to move, and its middle can go straight as well. */
export class Mover extends Frame {
  /** Its place in SolverWorld.movers, since wakeMover() was called for it. */
  id = -1
  kind: MoverKind = 'turn'
  /** True: the game sets the speed (drive). A ball cannot push it back. */
  drivenByCode = false
  /** The motor pushes with pushOn while on, else with pushOff. */
  on = false
  parts: number[] = []
  /** The box of its parts, see boxFromAbove(). */
  midX = 0
  midY = 0
  halfX = 0
  halfY = 0
  /** The box of its parts in its own frame, along x, y, and z. */
  own: readonly [Side, Side, Side] = [NO_SIDE, NO_SIDE, NO_SIDE]
  /** Where its parts are until the next motor tick, see tighten() in near-movers.ts. Whatever gives it another speed or place clears `isRight`. */
  readonly tight = { isRight: false, x: 0, y: 0, halfX: 0, halfY: 0 }
  /** The box that it does not leave, see near-movers.ts. The empty one touches nothing. */
  minX = FAR
  minY = FAR
  maxX = -FAR
  maxY = -FAR

  /** Speed of its middle (ox, oy) across the world. Only the game sets it, see the motion 'carried'. Always 0 for all others. */
  middleVx = 0
  middleVy = 0

  position = 0
  low = 0
  high = 0
  /** As in Ball. */
  readonly line = { position: 0, x: 0, y: 0, speed: 0, vx: 0, vy: 0, since: 0 }
  inverseInertia = 0
  pushOn = 0
  pushOff = 0
  maxSpeed = FAR

  // The motor works in ticks. speed is the speed in the middle of the tick, at speedTime.
  // acceleration gives the exact speed at any other moment. speedToCome is the second half of the tick's push.
  speed = 0
  acceleration = 0
  speedTime = 0
  speedToCome = 0

  /** It has no motor, but a bearing that rubs or a weight, see pullMovers(). It can rest anywhere. */
  isFree = false
  /** The speed that its bearing takes in each second, in rad/s². */
  brake = 0
  /** Where its weight is while its position is 0, seen from its axis, along x and y of its frame, in 1/m: gravity times this turns it, in rad/s². */
  hangX = 0
  hangY = 0
  /** The speed that gravity gave it at the start of this step. */
  pulled = 0
  /** The most that its bearing can take in this step, as an impulse. */
  mostHeld = 0

  /**
   * Rests on one of its stops. holdImpulse is the push that the motor can still take before the part leaves the stop. For a free one, it is what the
   * bearing and the stop took in this step, below 0 if that pushed the part down: they can take up to `mostHeld` in both ways.
   */
  atStop = false
  holdImpulse = 0
  /** Speed and holdImpulse when a joint solve begins, and the turning push of all its contacts together. */
  speedBefore = 0
  holdBefore = 0
  solveTurn = 0
  /** The work that it gave to balls in the last joint solve. Only for parts that the game leads. */
  work = 0
  /** The same for all earlier solves of this step together. */
  workBefore = 0
  /** Its highest speed in this step where it touched a ball in a solve. */
  fastest = 0
  /** The share of its speed that it still has in this step. */
  slowed = 1
  /** Waits until the next step, because it would crush a ball. */
  waiting = false
  /** So often in this step of the game. */
  timesBlocked = 0
}

/** So many balls beside each other in `there` are a row, as a power of 2. Measured with 8, 16, and 32 in a row. */
export const ROW = 4
export const UNKNOWN = -2

/** Most events change only one or two balls. So a search goes through the rows of these, and asks each other row only for its first contact. */
export class Row {
  /** Does one of them have to look for its next contact? Only a ball that gets its mark says so, see Ball.search. */
  waits = true
  /** The same for the other balls. */
  waitsForOthers = true
  /** If none waits: the ball that has the first contact with a part. -1: none. */
  first = UNKNOWN
}
const NO_ROW = new Row()

/**
 * One curved part, the corner of a shape that follows it, and the outgoing speed of the last piece and its direction. Part -1: free for the next curve.
 * age: so many steps have begun since then.
 */
export class Hop {
  part = -1
  corner = -1
  speed = 0
  age = 0
  nx = 0
  ny = 0
  nz = 0
}

export class Ball {
  active = true
  /** Not null: it is no ball but a shape that balls push, see outline.ts. Then `radius` reaches from its middle to its farthest point. */
  outline: Outline | null = null
  x = 0
  y = 0
  z = 0
  vx = 0
  vy = 0
  vz = 0
  /** Spin, in radians per second. */
  wx = 0
  wy = 0
  wz = 0
  /** Speed and spin when its last joint solve began. `solve` is the number of that one, or -1 if there was none in this step. */
  readonly start = { solve: -1, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, brakedX: 0, brakedY: 0 }
  /** Only for a shape: the speed that the table took from it in this step, and the most that it can take, see brakeOnTable(). */
  brakedX = 0
  brakedY = 0
  mostBraked = 0
  /** The visit of a joint solve that changed its speed last, see improve() in joint-solve.ts. */
  changedAt = 0
  /** It follows a curve in this joint solve. */
  hops = false
  /** The mover that may not push it harder, until this one has its full speed again. -1: none. */
  squeezedBy = -1
  radius = 0
  mass = 0
  inverseMass = 0
  inverseInertia = 0
  /** True: it has its own gravity and does not follow the world. Not a number that says "none", because a saved game holds only real ones. */
  ownGravity = false
  gravityX = 0
  gravityY = 0
  gravityZ = 0
  /** Shares of what the solids give, also between two balls. */
  bounce = 1
  grip = 1
  /** The other balls that it goes through now, by place. Both of a pair have each other. */
  through: number[] = []
  /** The `force` of the game on it in this step, as an acceleration. For a shape, its `pull`. */
  pullX = 0
  pullY = 0
  pullZ = 0
  /** Gravity and that force together. The speed inside of a step is that of its middle, see correctionNow(). */
  ax = 0
  ay = 0
  az = 0

  /** What they gave its speed at the start of this step. */
  pushedX = 0
  pushedY = 0
  pushedZ = 0
  /** For so many seconds, gravity still has to push it, see finishForces(). */
  owed = 0
  /** Did it touch something in this step? */
  touched = false

  /** Must look for its next contact again. */
  get search(): boolean {
    return this.mustSearch
  }
  set search(must: boolean) {
    this.mustSearch = must
    if (must) this.row.waits = true
  }
  /** The part of it that is still to do: only the carried parts, only the other balls. */
  get searchCarried(): boolean {
    return this.mustSearchCarried
  }
  set searchCarried(must: boolean) {
    this.mustSearchCarried = must
    if (must) this.row.waits = true
  }
  get searchMeetings(): boolean {
    return this.mustSearchMeetings
  }
  set searchMeetings(must: boolean) {
    this.mustSearchMeetings = must
    if (must) this.row.waitsForOthers = true
  }
  private mustSearch = true
  private mustSearchCarried = true
  private mustSearchMeetings = true
  /** Since the start of this step, see listBall(). */
  row = NO_ROW
  /** Where and when its straight way of now began, and its speed since then. See moveToNext() in step.ts. */
  readonly line = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, since: 0 }
  /** In this step, it belongs to a pile, see groups.ts. */
  inPile = false
  /** In this step, it belongs to a crowd, see crowd.ts. And did it in the last one? */
  inCrowd = false
  wasInCrowd = false
  /** Since it was in a crowd, it is still a little in another ball or in a wall. That is parted by place: a speed would be energy from nothing. */
  leftDeep = false

  /** Next contact with a fixed part and with a carried part. Hit -1: the search gave up early, move there and look again. */
  partTime = 0
  partHit = -1
  /** Which corner of a shape makes these contacts, see shape-time.ts. */
  partCorner = -1
  moverTime = 0
  moverHit = -1
  moverCorner = -1
  /** Slower than this into a surface counts as resting on it. */
  pressLimit = 0

  /** The curved parts that the ball follows, see hops.ts. */
  readonly hopsOff: Hop[] = []
  /** The fixed part that it touched last, or -1 if it also lies on others. */
  lastPart = -1
  /**
   * The carried part that the ball touched last, and the outgoing speed that its turning needed. Above 0, the ball hops off and comes back just as
   * fast. Below 0, it only closes a gap, and the shorter the tick, the faster. That is no hop: counted as one, a ball that flies away from a falling
   * flipper would seem to hit it, bounce, and get energy from nothing.
   */
  carrierPart = -1
  carrierSpeed = 0
  carrierCorner = -1
  /** Time of that touch since the start of the step, or below 0. Not on the clock of the world, which rounds more the older it gets. */
  touchTime = -1
  /** Has it left that part since then, or bounced off? Then it does not lie on it, see motor.ts. */
  leftCarrier = false
  /** Did that touch end the sliding, so that the ball rolls on the part? */
  rolls = false
  /** What the ball still needs to have the true speed of that touch, see letGo() in motor.ts. */
  restX = 0
  restY = 0
  restZ = 0
  /** Does `rest` count that the ball gets to a round end of the flipper before the tick ends, and its push ends there? */
  pushEnds = false

  /** Contacts at the same moment, see CONTACTS_BEFORE_HOLD. */
  momentTime = 0
  momentContacts = 0
  /** How many of them did not bounce. */
  momentRests = 0
  /** All contacts of this ball in this step. */
  stepContacts = 0
  /** Jammed: stands still until the next step. */
  held = false
  /** A part of the game keeps it, for example a saucer. No solid touches it, but for other balls it is a fixed thing. It is not active, and always held. */
  parked = false
  wasHeld = false
  timesHeld = 0
  startSpeedSquared = 0
  startSpinSquared = 0
  /** Its contacts are a chain from here on, see listContacts() in contacts.ts. */
  firstContact: Contact | null = null
  /** Contacts that are remembered for this ball. */
  contactCount = 0
  /** Owners of the parts that let this ball through at the moment. */
  passing: number[] = []
  /** When it leaves the first of them. */
  passTime = 0
  /** Was just put there and may overlap something. */
  justPlaced = true

  /** Does it go to and fro in one place? See swing.ts. */
  swings = false
  swingX = 0
  swingY = 0
  swingZ = 0
  swingWay = 0
  /** Has it touched anything in this time? In the air, only the game can hold it. */
  swingsOnIt = false
  swingTime = 0

  /** Speed at its last row in SolverWorld.ways. */
  wayVx = 0
  wayVy = 0
  wayVz = 0
  /** The fixed parts in the box from nearMin to nearMax. The empty box forces a search. */
  nearMinX = 0
  nearMinY = 0
  nearMaxX = -1
  nearMaxY = -1
  near: number[] = []
  /** The movers whose boxes this box reaches, and what SolverWorld.boxesOfMovers was then. -1: list them again. */
  readonly nearMovers: number[] = []
  boxesSeen = -1
}

/** A contact that lasts: rolling, resting, a corner, a pinch, a pile. Solved together with the others. */
export class Contact {
  ball = -1
  /** The other side: a part or a ball. The one that is not used is -1. */
  part = -1
  other = -1
  /** The corner of a shape that touches the part, see shape-time.ts. */
  corner = -1
  /** The next one with the same `ball`. */
  nextOfBall: Contact | null = null
  /** Counts in the solve that runs now. */
  live = false
  /** The share of its wanted speed that closes a small gap, below 0, or parts an overlap, above 0. */
  closing = 0
  nx = 0
  ny = 0
  nz = 0
  gap = 0
  /** Above 0, the ball lies in a nest, see nest.ts. */
  nest = 0
  /** Speed of the touched point when the mover has speed 1, and its share along the normal. */
  leverX = 0
  leverY = 0
  leverZ = 0
  leverNormal = 0
  /** The speed that the ball should leave with, and the outgoing speed that a curve gave before. */
  wantedSpeed = 0
  oldCurveSpeed = 0
  /** The part of wantedSpeed that only follows a curve, and the speed of the ball along that. */
  hop = 0
  speedOnCurve = 0
  /** One of its balls follows a curve. Then speedBefore is how fast the contact opened before the solve. Below 0 it closed. */
  paysHops = false
  speedBefore = 0
  impulseForSpeed = 0
  /** It was there at the end of the last step, so also after loading. */
  isOld = true
  /** See `slip` in curve.ts. */
  slipX = 0
  slipY = 0
  slipZ = 0
  push = 0
  rubX = 0
  rubY = 0
  rubZ = 0
  /** brakeUnder() in this solve. */
  brake = 0
  /** What the brake took from the spin, see brake.ts. */
  turnX = 0
  turnY = 0
  turnZ = 0
  /** The visit of a joint solve that found nothing to do here. 0: there was something to do. */
  settledAt = 0
  /** Pushes one round ago, and what the last round changed. See leapAhead() in leap.ts. */
  seenPush = 0
  seenRubX = 0
  seenRubY = 0
  seenRubZ = 0
  wayPush = 0
  wayRubX = 0
  wayRubY = 0
  wayRubZ = 0
  /** The pushes of the last step: the first guess for this step. */
  lastPush = 0
  lastRubX = 0
  lastRubY = 0
  lastRubZ = 0
  /** Also the first guess, for the brake. */
  lastTurnX = 0
  lastTurnY = 0
  lastTurnZ = 0
}

/**
 * The game decides what happens at a hit, before anything changes. It must not change the world.
 * speed: true speed toward the surface, seen from the surface. (nx, ny, nz) points away from it. time: game time.
 * Answer: -1 = normal bounce. 0 or more = the exact speed away from the surface right after the hit. -2 = the ball passes.
 * A ball that lies on the part asks again and again, with a speed near 0.
 */
export type OnHit = (part: number, ball: number, speed: number, nx: number, ny: number, nz: number, time: number) => number

/**
 * The same question when two of `balls` meet and at least one of them is a shape. `meeting` in shape-touch.ts says where. The answers -1, -2,
 * and a speed are for a ball. For two shapes, only -1 is possible.
 */
export type OnMeet = (first: number, second: number, speed: number) => number

/** Two balls met faster than `noBounceSpeed`, once or more often in a step. It must not change the world. (nx, ny, nz) points from the second to the first. */
export type OnBallHit = (first: number, second: number, speed: number, nx: number, ny: number, nz: number) => void

/** A contact that may bounce, with its direction toward the first ball, see bounce-in-turn.ts. */
export class Fast {
  first = 0
  /** -1: it is a part. */
  second = -1
  part = -1
  nx = 0
  ny = 0
  nz = 0
  /** It has thrown the ball away faster than it came, or let it pass. So it would do again and again at this moment: the solve asks once more. */
  isSpent = false
}

/** What groups.ts sorts. The lists keep their room. Each world has its own, because a game may step another one in its answer to a hit, in the middle of a solve. */
export class Groups {
  /** The live contacts of the group that is solved now, see runRounds(). Only the first ones are right. */
  readonly live: Contact[] = []
  /** The contacts that may bounce now. Only the first ones are right. */
  readonly fast: Fast[] = []
  /** One for each ball, and behind them one for each mover: who stands for its group. That one stands for itself. */
  readonly leaders: number[] = []
  /** For each leader. */
  readonly balls: number[] = []
  readonly contacts: Contact[][] = []
  /** The contacts of each group, in the order of their first ones. */
  readonly all: Contact[][] = []
}

/** What solves very large piles in another way, see crowd.ts. Without it, a step finds the exact moment of each touch, also in a pile. */
export interface CrowdSolver {
  /** When tick() is due next. FAR if there is no crowd in this step. */
  readonly nextTick: number
  /** All that is in the world and in no crowd. Two balls in a crowd are never searched for a meeting. */
  readonly outside: readonly number[]
  start(world: SolverWorld): void
  tick(world: SolverWorld): void
  motorPushed(world: SolverWorld): void
  hit(world: SolverWorld, id: number, other: number): void
  settle(world: SolverWorld): void
}

/** What `pinertia/crowds` really gives. The game sees only that it is there, and so the main entry holds nothing of it. */
export interface CrowdMaker extends CrowdWay {
  make(): CrowdSolver
}

export class SolverWorld {
  readonly crowds: CrowdSolver | null
  parts: Part[] = []
  movers: Mover[] = []
  /**
   * The movers that a step looks at, from low to high: all that a motor or a ball can move, and those that the game moves in this step or that still
   * have something of the last one. All others stand still, and a table with hundreds of them costs no more for that. Not their places: to look each one up in
   * `movers` made a step of one ball 7% longer. See wakeMover().
   */
  readonly awake: Mover[] = []
  /** Also the shapes that balls push, see places.ts. */
  balls: Ball[] = []
  /** The balls that are in the world since the start of the step. Most places are empty, and the loops of a step need not visit them. */
  readonly there: number[] = []
  readonly rows: Row[] = []
  contacts: Contact[] = []
  spareContacts: Contact[] = []
  /** Those that the joint solve of now is about, see groups.ts. */
  group: Contact[] = []
  groups = new Groups()
  onHit: OnHit = () => -1
  onMeet: OnMeet = () => -1
  onBallHit: OnBallHit = () => {}

  gravityX = 0
  gravityY = 0
  gravityZ = -9.81
  /** In 1/s, for all balls, see applyForces(). */
  drag = 0
  /** Slower impacts do not bounce. */
  noBounceSpeed = REST_SPEED
  ballBounce = BALL_BOUNCE
  ballFriction = BALL_FRICTION
  /** The bounce of something that moves makes no ball faster than this. */
  mostThrow = FAR
  /** A ball with more contacts than this in a step waits, see holdIfBusy(). Normal play needs up to about 60 for all balls together. */
  maxEvents = 200
  /** Null, or a ball that had too many contacts in the last step, and its place. The game can show it or act on it. */
  strained: { ball: number; x: number; y: number; z: number } | null = null

  time = 0
  /** Inside a step: its length, the time since its start, and the next moment when the motors work. */
  stepLength = 0
  now = 0
  nextMotorTick = 0
  /** Do two balls lie on the same moving part in this tick? */
  sharesPart = false
  motorsIdle = false
  /** A tick of the motors has begun, and no ball has looked for a carried part in it. None looks farther than to the end of a tick. */
  isNewTick = true
  /** Grows with each new box of a mover. */
  boxesOfMovers = 0
  /** How long the last step was, or the piece of one. */
  lastLength = STEP
  /** For how long gravity had pushed when each contact got its `lastPush`. Never 0. */
  lastPushLength = 1
  /** Loading a game begins a new one. */
  meetings = new Meetings()

  events = 0
  jointSolves = 0
  holds = 0
  stepsGivenUp = 0
  overlaps = 0

  /** A flat grid that lists the fixed parts near every place. Built again when gridReady is false. */
  gridReady = false
  /** The parts of each owner, in the order of `parts`. Made with the grid. */
  partsOf: Part[][] = []
  cellSize = 0.03
  gridX = 0
  gridY = 0
  gridWidth = 0
  gridHeight = 0
  grid: number[][] = []
  searchNumber = 0

  /** True: every step fills `ways` with the straight pieces of all balls, see ways.ts. */
  recordWays = false
  /** Only its first `wayNumbers` numbers are from this step. It never gets shorter, because it would leave garbage in each step to grow again. */
  readonly ways: number[] = []
  wayNumbers = 0
  /** For tests: called whenever the balls have moved, also in the middle of a step. */
  onMoved: (() => void) | null = null

  constructor(crowds: CrowdSolver | null = null) {
    this.crowds = crowds
  }
}
