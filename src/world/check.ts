// Refuses solids and balls that cannot work, before anything changes. Each error names the solid and says how to repair it.
import type {
  Bounce,
  BallSize,
  BallState,
  Kick,
  NewBall,
  OwnValues,
  Pose,
  Road,
  RoadPiece,
  Sensor,
  Shape,
  Solid,
} from '../base/api.ts'
import type { Mm, XY, XYZ } from '../base/units.ts'
import { boxOf, withRoom } from './box.ts'
import { distanceTo } from './distance.ts'
import {
  heightsOf,
  isGround,
  roundsOf,
  sidesOfOutline,
  trianglesOf,
  turnOf,
  type Arc,
  type Block,
  type Floor,
  type PathRoad,
  type PieceRoad,
  type Wall,
} from './geometry.ts'
import { limits } from '../base/limits.ts'
import { no, type ErrorCode } from '../base/errors.ts'
import { canUse, isNormal, RADIANS } from '../base/math.ts'
import { LEAST_FAST } from '../base/rubber.ts'
import { FAR } from '../solver/constants.ts'
import type { Mover } from '../solver/world.ts'
import { sizeInSolver } from './balls.ts'
import { cornersAt, FINE, leftOf, stopsOf, wayAt } from './pieces.ts'
import { cross, dot, lengthOf, minus, plus, unit } from '../base/vectors.ts'

/** The fields of everything that comes in. A field with ? may be missing. */
const FIELDS: Readonly<Record<string, string>> = {
  solid: 'id shapes bounce grip motion? brake? spinBrake? sensor? tag? kick? decide?',
  sensor: 'id shapes sensor motion? brake? spinBrake? tag?',
  kick: 'speed above?',
  bounce: 'slow fast',
  wall: 'is path thick thickEnd? bottom? top',
  arc: 'is at radius start sweep thick bottom? top',
  road: 'is path width side',
  'road in pieces': 'is at angle slope? width side pieces',
  go: 'go width?',
  up: 'up radius shift? width?',
  floor: 'is outline z?',
  block: 'is corners round bottom? top',
  turn: 'is at axis?',
  slide: 'is along',
  carried: 'is at letsGo?',
  pushed: 'is at mass brake within',
  hinge: 'is at axis? stops? tipSpeed? tipMass? tipBrake? hang?',
  tipSpeed: 'up down?',
  change: 'radius? mass? gravity? bounce? grip? ignores? tag?',
  place: 'at velocity? spin?',
  ball: 'at velocity? spin? radius? mass? tag? gravity? bounce? grip? ignores?',
  createWorld: 'maxBalls? gravity? is2D? crowds?',
  load: 'solidsMayDiffer?',
  pose: 'at angle velocity?',
  asking: 'layer? ball?',
  growing: 'layer? from?',
}
/** What only a world with heights has. A sensor of a 2D world has no brake, because nothing rolls on it. */
const HEIGHTS = /^(top|bottom|axis|hang|spinBrake)\b/
const namesOf = (kind: string, is2D: boolean): string[] => {
  const names = FIELDS[kind]!.split(' ')
  if (!is2D) return names
  const inBoth = names.filter((name) => !HEIGHTS.test(name) && `${kind} ${name}` !== 'sensor brake?')
  return ['solid', 'sensor', 'ball', 'place', 'change'].includes(kind) ? [...inBoth, 'layer?'] : inBoth
}
/** Made once, because a game may call `carry` for many solids in each step. */
const listsOf = (
  is2D: boolean,
): Readonly<Record<string, { readonly names: readonly string[]; readonly known: readonly string[] }>> =>
  Object.fromEntries(
    Object.keys(FIELDS).map((kind) => {
      const names = namesOf(kind, is2D)
      return [kind, { names, known: names.map((name) => name.replace('?', '')) }]
    }),
  )
const [IN_3D, IN_2D] = [listsOf(false), listsOf(true)]
const fieldsOf = (kind: string, is2D: boolean): { readonly names: readonly string[]; readonly known: readonly string[] } =>
  (is2D ? IN_2D : IN_3D)[kind]!
const FOR_2D = 'open a 2D world with `createWorld({ is2D: true })`'

const A_BALL = 'give { at: [x, y, z], velocity: [vx, vy, vz], spin: [sx, sy, sz] } of the ball'
const A_BALL_2D = 'give { at: [x, y], velocity: [vx, vy], spin, layer } of the ball'
/** A `Ball` says its state in another way than `place` and `add` take it. */
const RENAMED: Readonly<Record<string, string>> = {
  ...{ 'place id': A_BALL, 'place x': A_BALL, 'ball id': A_BALL, 'ball x': A_BALL },
}

const LIST = 'a list'
/** What a field holds. All others hold a number, and '' has a check of its own. */
const HOLDS: Readonly<Record<string, string>> = {
  ...{ id: 'a text', is: 'a text', tag: 'a text' },
  ...{ sensor: 'true or false', letsGo: 'true or false', is2D: 'true or false', solidsMayDiffer: 'true or false' },
  ...{ shapes: LIST, path: LIST, outline: LIST, corners: LIST, within: LIST, stops: LIST, pieces: LIST },
  ...{ at: LIST, axis: LIST, along: LIST, velocity: LIST, spin: LIST, decide: 'a function' },
  ...{ motion: 'an object', tipSpeed: 'an object', bounce: '', kick: '', layer: '' },
}

/** Plain JavaScript may give anything, and `'0.5' <= 1` is true. */
const isBetween = (value: unknown, least: number, most: number): boolean =>
  typeof value === 'number' && value >= least && value <= most

const kindOf = (value: unknown): string =>
  Array.isArray(value)
    ? LIST
    : ({ string: 'a text', boolean: 'true or false', function: 'a function', number: 'a number' }[typeof value as string] ??
      'an object')

const FINITE = 'use finite numbers, up to 1e77'

/** Before anything looks at its fields: a number has none, so nothing would be wrong with them. */
export function checkObject(who: string, what: string, given: unknown): void {
  if (given === null || typeof given !== 'object' || Array.isArray(given))
    no('bad-input', who, `${what} is ${shown(given)}`, 'give an object with fields')
}

/** What it says whenever a game sets `is2D` of a running world. */
export const keepsItsKind = (): never =>
  no('bad-input', 'world', '`is2D` cannot be set, because a world never changes its kind', FOR_2D)

/** How to repair a field that this kind does not have. */
function ifUnknown(kind: string, name: string, known: readonly string[], is2D: boolean): string {
  // A pose has no kind of world, because `carry` and `jump` take the same in both.
  if (name === 'layer' && kind === 'pose') return 'leave it out: `layer` stands beside `shapes` in `put`, and only in a 2D world'
  if (name === 'layer')
    return is2D ? 'write it beside `shapes`: it belongs to the whole solid' : `only a 2D world has layers: ${FOR_2D}`
  if (is2D && HEIGHTS.test(name))
    return name === 'top' || name === 'bottom'
      ? 'leave it out: a 2D world has no heights, and `layer` says what lies above something else'
      : 'leave it out: in 2D, everything turns around the axis that points out of the picture'
  const other = RENAMED[`${kind} ${name}`] ?? `use only ${known.join(', ')}`
  return is2D && other === A_BALL ? A_BALL_2D : other
}

/** Everything here is copied, and a copy has only the own fields. So what comes from a class would be missing without a word. Only `decide` may be a method. */
export function checkOwned(who: string, kind: string, given: object, is2D = false): void {
  for (const name of fieldsOf(kind, is2D).known)
    if (name !== 'decide' && name in given && !Object.keys(given).includes(name))
      no('bad-input', who, `"${name}" of "${kind}" comes from its class`, 'give a plain object')
}

export function checkFields(who: string, kind: string, given: object, is2D = false): void {
  checkObject(who, `"${kind}"`, given)
  checkOwned(who, kind, given, is2D)
  const { names, known } = fieldsOf(kind, is2D)
  for (const [name, value] of Object.entries(given)) {
    if (value === undefined) continue
    const holds = is2D && name === 'spin' ? 'a number' : (HOLDS[name] ?? 'a number')
    if (!known.includes(name)) no('bad-input', who, `"${kind}" has no field "${name}"`, ifUnknown(kind, name, known, is2D))
    if (typeof value === 'string' && holds !== 'a text')
      no('bad-input', who, `"${name}" of "${kind}" is the text "${value}"`, `give ${holds || 'a number'} without quotes`)
    if (Array.isArray(value) && value.length === 0)
      no('bad-input', who, `"${name}" of "${kind}" is an empty list`, 'give at least one')
    if (!isFinite(value)) {
      const wrong = [value].flat(9).find((x) => typeof x === 'number' && !isNormal(x))
      const which = wrong === undefined ? '' : `: a number of ${name} is ${wrong}`
      no('bad-input', who, `"${name}" of "${kind}" holds something that is not a normal number${which}`, FINITE)
    }
    if (holds && kindOf(value) !== holds) no('bad-input', who, `"${name}" of "${kind}" is ${kindOf(value)}`, `give ${holds}`)
  }
  let missing = ''
  for (const name of names)
    if (!name.endsWith('?') && (given as Record<string, unknown>)[name] === undefined) missing += `, ${name}`
  if (missing)
    no(
      'bad-input',
      who,
      `"${kind}" needs ${missing.slice(2)}`,
      `add ${missing.slice(2)}${/\btop\b/.test(missing) ? `, or ${FOR_2D}` : ''}`,
    )
}

function isFinite(value: unknown): boolean {
  if (typeof value === 'number') return isNormal(value)
  if (!Array.isArray(value)) return value !== null
  // A loop that also sees the holes of a list, and makes no other list.
  for (const item of value as unknown[])
    if ((typeof item !== 'number' && typeof item !== 'object') || !isFinite(item)) return false
  return value.length > 0
}

/** Only who gave two numbers may have meant a 2D world, also in an object or in a list of another kind. */
const orIn2D = (v: unknown): string =>
  v && typeof v === 'object' && ('length' in v ? v.length === 2 : 'x' in v && !('z' in v)) ? `, or ${FOR_2D}` : ''

export function checkVector(who: string, what: string, v: XYZ, code: ErrorCode = 'bad-input'): void {
  if (!isVector(v, isNormal))
    no(code, who, `${what} is not three normal numbers`, `give a list [x, y, z], each up to 1e77${orIn2D(v)}`)
}

/** The same in a 2D world. */
export function checkPair(who: string, what: string, v: XY, isOne = isNormal, code: ErrorCode = 'bad-input'): void {
  if (!(Array.isArray(v) && v.length === 2 && isOne(v[0]) && isOne(v[1])))
    no(code, who, `${what} is not two normal numbers`, 'give a list [x, y], each up to 1e77: this world is 2D')
}

/** In layers, both ways from 0. Chosen: more than a table needs. */
export const MOST_LAYERS = 99

export function checkLayer(who: string, layer: unknown): void {
  if (!Number.isInteger(layer) || !isBetween(layer, -MOST_LAYERS, MOST_LAYERS))
    no('bad-input', who, `its layer is ${shown(layer)}`, `use a whole number from -${MOST_LAYERS} to ${MOST_LAYERS}`)
}

/** A pushed solid never leaves its area, so also a pull that nobody can square can be calculated. Only after the step it is clear which one is too much. */
export function checkPull(id: string, pull: XYZ): void {
  if (!isVector(pull, Number.isFinite))
    no('bad-input', id, 'the pull is not three normal numbers', `give a list [x, y, z]${orIn2D(pull)}`)
}

const isVector = (v: XYZ, isOne: (x: unknown) => boolean): boolean =>
  Array.isArray(v) && v.length === 3 && isOne(v[0]) && isOne(v[1]) && isOne(v[2])

/** A text that looks like a number is wrong only because it is a text, and a list only because it is a list. */
export const shown = (value: unknown): string =>
  typeof value === 'string'
    ? `the text "${value}"`
    : Array.isArray(value)
      ? LIST
      : value && typeof value === 'object'
        ? 'an object'
        : `${value}`

/** A text such as 'false' would count as true. */
export function checkSwitch(who: string, what: string, on: boolean): void {
  if (typeof on !== 'boolean') no('bad-input', who, `${what} is ${shown(on)}`, 'use true or false')
}

/** Only a 2D world has layers to ask for. */
export function checkNoLayer(who: string, given: unknown): void {
  if (given && typeof given === 'object')
    no('bad-input', who, 'it got an object, and a 3D world has no layers', `use only numbers, or ${FOR_2D}`)
}

/** A question about a place: 0 asks for a point. `ball` is the one that asks, if there is one. */
export function checkQuestion(who: string, at: XYZ, radius: Mm, ball: unknown): void {
  checkVector(who, 'the place', at)
  checkNoLayer(who, ball)
  if (!isBetween(radius, 0, FARTHEST)) no('bad-input', who, `the radius is ${shown(radius)}`, 'use 0 or more, up to 1e9 mm')
}

/** Chosen, in mm. Rounding would eat the size of a ball long before the numbers end. */
export const FARTHEST: Mm = 1e9

export function checkRadius(who: string, radius: Mm): void {
  if (!isBetween(radius, Number.MIN_VALUE, FARTHEST))
    no('bad-input', who, `the radius is ${shown(radius)}`, 'use more than 0, up to 1e9 mm')
}

/** What two balls do when they hit each other. */
export function checkBallHits(name: 'ballBounce' | 'ballGrip', share: number): void {
  if (!isBetween(share, 0, 1)) no('bad-input', name, `it is ${shown(share)}`, 'use a share from 0 to 1')
}

export function checkDrag(drag: number): void {
  if (!(isNormal(drag) && drag >= 0)) no('bad-input', 'drag', `it is ${shown(drag)}`, 'use 0 or more, in 1/s, and 0 for none')
}

/** What every solid has, in 3D and in 2D. Returns its id. */
export function checkBasics(solid: { readonly id: string; readonly shapes: readonly unknown[] }): string {
  const who = solid?.id
  if (typeof who !== 'string' || !who) no('bad-input', 'A solid', 'it has no id', 'give it a unique name')
  if (!Array.isArray(solid.shapes) || solid.shapes.length === 0)
    no('bad-input', who, 'it has no shapes', 'give a list with at least one shape')
  return who
}

/** `is2D`: no ball can come from above, see `checkBlocks`. */
export function checkSolid(solid: Solid | Sensor, is2D = false): void {
  const who = checkBasics(solid)
  checkFields(who, solid.sensor ? 'sensor' : 'solid', solid)
  if (!solid.sensor) {
    checkShare(who, 'grip', solid.grip)
    checkBounce(who, solid.bounce)
    if (solid.kick !== undefined) checkKick(who, solid.kick, solid.decide)
  }
  for (const name of ['brake', 'spinBrake'] as const) {
    checkShare(who, name, solid[name] ?? 0)
    if (!solid[name] && !(name === 'brake' && solid.sensor && solid.brake !== undefined)) continue
    if (solid.motion?.is === 'hinge' || solid.motion?.is === 'carried')
      no('bad-input', who, `a ${solid.motion.is} solid cannot have a \`${name}\``, 'leave it out')
    if (solid.motion?.is === 'pushed')
      no(
        'bad-input',
        who,
        `\`${name}\` stands beside \`motion\`, and there it is for balls that roll on it`,
        name === 'brake' ? 'write it as `motion.brake`, which slows the solid itself' : 'leave it out',
      )
  }
  const isPushed = solid.motion?.is === 'pushed'
  if (!isPushed && solid.shapes.some((shape) => shape?.is === 'block')) checkBlocks(solid, is2D)
  const ifDent = isPushed ? IF_DENT : solid.sensor ? 'build it from several blocks' : null
  for (const shape of solid.shapes) checkShape(who, shape, ifDent)
  if (solid.sensor) checkSensor(solid)
  if (solid.motion) checkMotion(who, solid.motion)
  if (isPushed) checkPushed(solid)
  const other = solid.motion?.is === 'carried' && solid.shapes.find(({ is }) => is !== 'wall')
  if (other) no('bad-input', who, `a carried solid cannot have the shape ${other.is}`, "build its outline from the shape 'wall'")
}

function checkShare(who: string, name: string, share: number): void {
  if (!isBetween(share, 0, 1)) no('bad-input', who, `${name} is ${share}`, 'use a share from 0 to 1')
}

function checkKick(who: string, kick: Kick, decide: unknown): void {
  if (decide) no('bad-input', who, 'it has `kick` and `decide`', 'leave out `kick`, and let `decide` answer its speed')
  if (typeof kick !== 'number') checkFields(who, 'kick', kick)
  for (const [name, speed] of Object.entries(typeof kick === 'number' ? { kick } : kick))
    if (!(speed >= 0)) no('bad-input', who, `${name} is ${speed}`, 'use a speed from 0 on in m/s')
  if (typeof kick !== 'number' && kick.above !== undefined && kick.above < limits.restSpeed)
    no(
      'bad-input',
      who,
      `\`above\` of its kick is ${kick.above}`,
      `use at least ${limits.restSpeed} m/s: gravity gives a ball that only lies there almost as much in each step, and it would be kicked`,
    )
}

function checkBounce(who: string, bounce: Bounce): void {
  if (typeof bounce === 'number') return checkShare(who, 'bounce', bounce)
  if (Array.isArray(bounce)) no('bad-input', who, 'bounce is a list', 'give one number, or { slow, fast } for rubber')
  checkFields(who, 'bounce', bounce)
  const { slow, fast } = bounce
  checkShare(who, 'slow of bounce', slow)
  checkShare(who, 'fast of bounce', fast)
  if (fast > slow)
    no(
      'bad-input',
      who,
      `rubber gives back ${fast} of a fast hit, more than ${slow} of a slow one`,
      'make fast at most as large as slow',
    )
  // Rounding must not refuse exactly a fifth.
  const least = slow * LEAST_FAST
  if (fast < least - 1e-9)
    no(
      'bad-input',
      who,
      `rubber gives back only ${fast} of a fast hit, and ${slow} of a slow one`,
      `use at least a fifth of slow for fast, here ${Math.ceil(least * 1000 - 1e-6) / 1000}`,
    )
}

/** With more turns, an angle has too few digits left for the place of a wall: here, the end of a wall of 1 m is still right to 0.0001 mm. */
const isTurn = (angle: number): boolean => isNormal(angle) && Math.abs(angle * RADIANS) <= FAR

/**
 * Only for speed: a game may call `carry` for many solids in each step, and nearly every place is right. True only if checkPlace() has nothing to refuse.
 * False says nothing.
 */
function isRightPlace(to: Pose): boolean {
  if (!to || Object.getPrototypeOf(to) !== Object.prototype) return false
  let fields = 0
  for (const name in to) {
    if (name !== 'at' && name !== 'angle') return false
    fields++
  }
  const { at, angle } = to
  return fields === 2 && Array.isArray(at) && at.length === 2 && isNormal(at[0]) && isNormal(at[1]) && isTurn(angle)
}

export function checkPlace(who: string, to: Pose & { readonly velocity?: XY }): void {
  if (isRightPlace(to)) return
  checkObject(who, 'its new place', to)
  const { at, angle, velocity = at } = to
  checkLength(who, 'at', at, 2)
  // Nobody reads it, but the answer of `where` may be given back.
  checkLength(who, 'velocity', velocity, 2)
  if (!at.every(isNormal) || !isTurn(angle))
    no(
      'bad-input',
      who,
      `its new place is ${at.join(', ')}, turned by ${angle}`,
      'use normal numbers, and an angle of less than 150 million turns',
    )
  checkFields(who, 'pose', to)
}

function checkSensor({ id, shapes, motion, brake }: Sensor): void {
  if (brake !== undefined) return checkGround(id, shapes, motion)
  const thin = shapes.find(({ is }) => is === 'road' || is === 'floor')
  if (thin) no('bad-input', id, `a sensor cannot be a ${thin.is}, which has no inside`, "use the shape 'wall' or 'arc'")
  if (motion?.is === 'hinge')
    no('bad-input', id, 'a sensor cannot be a hinge, because no ball can push it', "use 'turn' or 'slide'")
  if (motion?.is === 'carried') no('bad-input', id, 'a sensor cannot be carried', "use 'turn' or 'slide'")
}

function checkGround(id: string, shapes: readonly Shape[], motion: unknown): void {
  if (shapes.some((shape) => shape.is !== 'floor' || shape.z === undefined))
    no(
      'bad-input',
      id,
      'a sensor with a `brake` is a ground, and it has a shape that is no floor, or one that leans',
      "use only the shape 'floor' with its `z`, or leave out `brake`",
    )
  if (motion) no('bad-input', id, 'a ground cannot move', 'remove `motion`')
}

/** `ifDent`: how to repair a block with a dent, or null if it may have one. */
function checkShape(who: string, shape: Shape, ifDent: string | null): void {
  if (!['wall', 'arc', 'road', 'floor', 'block'].includes(shape?.is))
    no('bad-input', who, `nobody knows the shape "${shape?.is}"`, 'use wall, arc, road, floor, or block')
  if (shape.is === 'road') return checkRoad(who, shape)
  checkFields(who, shape.is, shape)
  if (shape.is === 'floor') checkFloor(who, shape)
  else checkUpright(who, shape, ifDent)
}

function checkUpright(who: string, shape: Wall | Arc | Block, ifDent: string | null): void {
  const [name, size] = shape.is === 'block' ? ['round', shape.round] : ['thick', shape.thick]
  if (size <= 0) no('bad-input', who, `${name} of the ${shape.is} is ${size}`, 'use more than 0')
  const [low, high] = heightsOf(shape)
  if (high <= low)
    no('bad-input', who, `the ${shape.is} ends at height ${high} and starts at ${low}`, 'make `top` larger than `bottom`')
  if (shape.is === 'block') return checkCorners(who, shape, ifDent)
  if (shape.is === 'wall') {
    if ((shape.thickEnd ?? 1) <= 0) no('bad-input', who, `thickEnd of the wall is ${shape.thickEnd}`, 'use more than 0')
    shape.path.forEach((point) => checkLength(who, 'path', point, 2))
    return
  }
  checkLength(who, 'at', shape.at, 2)
  if (shape.radius <= shape.thick / 2)
    no(
      'bad-input',
      who,
      `the arc has radius ${shape.radius} and is ${shape.thick} thick`,
      'use more than half of `thick` as the radius, or a post',
    )
  if (shape.sweep <= 0 || shape.sweep > 360)
    no('bad-input', who, `sweep of the arc is ${shape.sweep}`, 'use more than 0, up to 360')
  if (!isTurn(shape.start)) no('bad-input', who, `start of the arc is ${shape.start}`, 'use 0 to 360')
}

function checkLength(who: string, name: string, point: readonly number[], length: number): void {
  if (!Array.isArray(point) || point.length !== length || point.some((value) => typeof value !== 'number'))
    no('bad-input', who, `"${name}" needs ${length} numbers for each point`, `give ${length === 2 ? 'x, y' : 'x, y, z'}`)
}

/** A road says where it goes in one of two ways. */
export function checkRoad(who: string, road: Road): void {
  if (!road.path === !road.pieces)
    no(
      'bad-input',
      who,
      'a road goes along a `path` or in `pieces`',
      'give one of the two, and with pieces also `at` and `angle`',
    )
  checkFields(who, road.path ? 'road' : 'road in pieces', road)
  if (road.path) checkPath(who, road)
  else checkPieces(who, road)
}

/** Twice the area of a triangle, in mm². Less is a mistake. */
const LEAST_AREA = 0.01

function checkPath(who: string, road: PathRoad): void {
  const { path, width, side } = road
  if (width <= 0) no('bad-input', who, `width of the road is ${width}`, 'use more than 0')
  if (side !== 0 && !(side >= LEAST)) no('bad-input', who, `side of the road is ${side}`, `use 0, or at least ${LEAST}`)
  if (path.length < 2) no('bad-input', who, 'a road needs at least two points', 'add a point')
  // Farther away, the plane of a triangle has too few digits for a ball.
  for (const value of [width, side]) checkNumber(who, 'a size of the road', value, 0, FARTHEST)
  path.forEach((point) => {
    checkLength(who, 'path', point, 3)
    for (const value of point) checkNumber(who, 'a number of path', value, -FARTHEST, FARTHEST)
  })
  const ways = path.slice(1).map((point, i): XYZ => [point[0] - path[i]![0], point[1] - path[i]![1], 0])
  ways.forEach((way, i) => {
    if (lengthOf(way) < 0.1)
      no('bad-input', who, `points ${i} and ${i + 1} of the road are on or straight above each other`, 'remove one of them')
    const before = ways[i - 1]
    // Beyond this, the edges meet more than one road width away from the point.
    if (before && dot(before, way) < -0.5 * lengthOf(before) * lengthOf(way)) {
      no('bad-input', who, `the road turns by more than 120 degrees at point ${i}`, 'give the bend more points')
    }
  })
  for (const [a, b, c] of trianglesOf({ ...road, side: 0 })) {
    if (cross(minus(b, a), minus(c, a))[2] > LEAST_AREA) continue
    no(
      'bad-input',
      who,
      `the road folds over itself near ${a.map(Math.round).join(', ')}`,
      'make the bend wider, or the road narrower',
    )
  }
}

/** In mm. Something shorter than this is a mistake. */
const LEAST = 0.001
/** In mm: 1 km. What is larger is a mistake, and far beyond it a calculation has too few digits. */
const MOST = 1e6

function checkNumber(who: string, what: string, value: unknown, least = -MOST, most = MOST): void {
  if (!isBetween(value, least, most)) no('bad-input', who, `${what} is ${value}`, `use a number from ${least} to ${most}`)
}

/** The numbers of a road or of one of its pieces. */
function checkNumbers(who: string, what: string, given: object): void {
  for (const [name, value] of Object.entries(given)) {
    if (value === undefined || ['is', 'at', 'pieces'].includes(name) || (name === 'side' && value === 0)) continue
    if (name === 'up') checkNumber(who, `up of ${what}`, value, -360, 360)
    else checkNumber(who, `${name} of ${what}`, value, ['angle', 'slope', 'shift'].includes(name) ? -MOST : LEAST)
  }
}

function checkPoint(who: string, name: string, point: XYZ): void {
  checkLength(who, name, point, 3)
  for (const value of point) checkNumber(who, `a number of ${name}`, value)
}

function checkPieces(who: string, road: PieceRoad): void {
  const { at, side, pieces } = road
  let { width } = road
  checkPoint(who, 'at', at)
  checkNumbers(who, 'the road', road)
  if (!Array.isArray(pieces)) no('bad-input', who, 'pieces of the road is no list', 'give a list such as [{ go: 100 }]')
  pieces.forEach((piece: RoadPiece, i) => {
    const it = `piece ${i} of the road`
    if (typeof piece !== 'object' || piece === null || 'go' in piece === 'up' in piece)
      return no('bad-input', who, `${it} is not one of the two kinds`, 'use { go: mm }, or { up: degrees, radius: mm }')
    checkFields(who, 'go' in piece ? 'go' : 'up', piece)
    checkNumbers(who, it, piece)
    const before = width
    width = piece.width ?? width
    if ('go' in piece) return
    const { up, radius, shift = 0 } = piece
    // The search for the nearest place of an edge or wall that also goes to the side needs a bend that is not almost a line. In a bend up, the
    // upper edges of the walls are the shortest, and with walls as high as the radius nothing is left of them.
    const most = (Math.abs(up) * RADIANS * (up > 0 ? radius - side : radius)) / 2
    const aside = Math.abs(shift) + Math.abs(width - before) / 2
    if (aside + LEAST > most)
      no('bad-input', who, `${it} is too short or too tight: its edges go ${aside} mm to a side, and ${most.toFixed(3)} is too little for that`, 'use a larger radius or angle, or less `side` or `shift`') // prettier-ignore
  })
  checkCrossing(who, road)
}

/** Seen from the side, a road is a line that can cross itself only after half a turn. There, its two ways must be beside each other. */
function checkCrossing(who: string, road: PieceRoad): void {
  const stops = stopsOf(road, FINE)
  const [first, last] = [stops[0]!, stops[stops.length - 1]!]
  // Only a road that is nothing but a closed drum may end on its own start.
  if (lengthOf(minus(last.at, first.at)) < LEAST && first.width === last.width && Math.abs(last.slope - first.slope) < 540) return
  const [ahead, left] = [wayAt(road, 0), leftOf(road)]
  const points = stops.map(({ at }): XYZ => [dot(at, ahead), at[2], dot(at, left)])
  let [least, most] = [first.slope, first.slope]
  for (let j = 1; j < stops.length; j++) {
    const to = stops[j]!
    least = Math.min(least, to.slope)
    most = Math.max(most, to.slope)
    // Most roads never turn so far, and a long one has many pairs of lines.
    if (most - least < 180) continue
    for (let i = 1; i < j; i++) {
      const from = stops[i - 1]!
      if (Math.abs(to.slope - from.slope) < 180) continue
      const [a, b, c, d] = [points[i - 1]!, points[i]!, points[j - 1]!, points[j]!]
      const apart = (from.width + to.width) / 2
      const aside = Math.max(Math.abs(a[2] - c[2]), Math.abs(a[2] - d[2]), Math.abs(b[2] - c[2]), Math.abs(b[2] - d[2]))
      if (aside < apart - LEAST && doMeet(a, b, c, d))
        no('bad-input', who, `the road runs into itself at [${to.at.map(Math.round).join(', ')}]`, `give the loop before that more \`shift\`: its two ways need ${apart} mm from middle to middle there`) // prettier-ignore
    }
  }
}

/** Do the lines from a to b and from c to d cross or almost touch, seen from the side? Then no way shows a gap between them, also not one across a line. */
const doMeet = (a: XYZ, b: XYZ, c: XYZ, d: XYZ): boolean =>
  [[1, 0], [0, 1], [a[1] - b[1], b[0] - a[0]], [c[1] - d[1], d[0] - c[0]]].every(([x, y]) => {
    const [p, q, r, s] = [a, b, c, d].map((point) => point[0] * x! + point[1] * y!) as [number, number, number, number]
    const gap = FINE * lengthOf([x!, y!, 0])
    return Math.min(p, q) - Math.max(r, s) <= gap && Math.min(r, s) - Math.max(p, q) <= gap
  }) // prettier-ignore

/** Chosen, in mm. A corner that is farther from the plane of its floor is a mistake. Less comes from rounding, and nobody sees the edge. */
const SAME_PLANE = 0.1

function checkFloor(who: string, floor: Floor): void {
  const { outline, z } = floor
  const what = 'the outline of a floor'
  if (z !== undefined) {
    checkOutline(who, 'outline', what, outline, 'build it from several floors')
    if (trianglesOf(floor).length === 0) noArea(who, what)
    return
  }
  for (const point of outline) checkPoint(who, 'outline', point as XYZ)
  // It is cut into triangles from its first corner, and all of them must look to the same side.
  const normals = trianglesOf(floor).map(([a, b, c]) => cross(minus(b, a), minus(c, a)))
  const all = normals.reduce((sum, normal) => plus(sum, normal), [0, 0, 0])
  const up = unit(all)
  const isFlat = outline.every((point) => Math.abs(dot(up, minus(point as XYZ, outline[0] as XYZ))) <= SAME_PLANE)
  if (!isFlat || lengthOf(all) < LEAST_AREA || normals.some((normal) => dot(normal, up) < -LEAST_AREA))
    no('bad-input', who, 'the outline of a floor that leans is not flat, has a dent, or lies on one line', 'build it from several floors of three corners') // prettier-ignore
}

const noArea = (who: string, what: string): never =>
  no('bad-input', who, `${what} has no area`, 'give at least three points that are not on one line')

/** An outline must turn to the same side at every point, and only once around. With `ifDent` null, it may have dents and cross itself. */
function checkOutline(who: string, field: string, what: string, outline: readonly XY[], ifDent: string | null): void {
  outline.forEach((point) => checkLength(who, field, point, 2))
  const ways = sidesOfOutline(outline)
  let side = 0
  ways.forEach((way, i) => {
    const next = ways[(i + 1) % ways.length]!
    const turn = turnOf(way, next)
    if (turn === 0 && dot(way, next) <= 0)
      no('bad-input', who, `${what} turns back on itself`, 'remove the point on the way back')
    if (ifDent !== null && side && turn && turn !== side) no('bad-input', who, `${what} has a dent`, ifDent)
    side ||= turn
  })
  if (side === 0) noArea(who, what)
  if (ifDent !== null && roundsOf(ways) > 1)
    no('bad-input', who, `${what} crosses itself`, 'give the points in the order of the edge')
}

/** Chosen, in mm. Corners that are closer together are one corner, given twice. */
const LEAST_SIDE = 0.01

const IF_DENT = 'leave out the corner in the dent: its body has none, and only its picture may'

function checkCorners(who: string, { corners, round: r }: Block, ifDent: string | null): void {
  corners.forEach((point) => checkLength(who, 'corners', point, 2))
  // At the tip of a corner without rounding, no direction is the right one.
  if (r <= 0) no('bad-input', who, `round of the block is ${r}`, 'use more than 0: 0.05 mm looks sharp')
  corners.forEach(([x, y], i) => {
    const [nextX, nextY] = corners[(i + 1) % corners.length]!
    if (corners.length > 1 && lengthOf([nextX - x, nextY - y, 0]) < LEAST_SIDE)
      no('bad-input', who, `corner ${i} of the block and the next one are at the same place`, 'remove one of them')
  })
  if (corners.length > 2) checkOutline(who, 'corners', 'the block', corners, ifDent)
}

/** A block of a solid that no ball pushes has only its sides, and no lid. So in 3D, a ball could fall into it from above. */
function checkBlocks({ id, motion, sensor }: Solid | Sensor, is2D: boolean): void {
  if (!is2D && !sensor)
    no('bad-input', id, "a block is only for the motion 'pushed' and for a sensor", "build other solids from the shape 'wall'")
  if (motion && motion.is !== 'slide')
    no(
      'bad-input',
      id,
      `a block cannot have the motion '${motion.is}'`,
      "let it stand still or slide, or build it from the shape 'wall'",
    )
}

function checkPushed({ id, shapes, motion, sensor }: Solid | Sensor): void {
  if (motion?.is !== 'pushed') return
  if (sensor) no('bad-input', id, 'a sensor cannot be pushed', "use 'turn' or 'slide'")
  const [block] = shapes
  if (shapes.length !== 1 || block?.is !== 'block')
    return no('bad-input', id, 'a pushed solid needs exactly one shape, a block', 'draw its outer edge as a `block`')
  checkWithin(id, block, motion.within, [0, 0])
}

/** The edge of its area only stops it from the inside. `way` is how far the block is from where it is drawn. */
export function checkWithin(
  who: string,
  { corners, round: r }: Block,
  within: readonly XY[],
  [wayX, wayY]: XY,
  over: Mm = ROUNDED,
): void {
  const toEdge = distanceTo([areaOf(within)])
  for (const [x, y] of corners)
    if (toEdge([x + wayX, y + wayY, 0]) > over - r)
      no('bad-input', who, `its corner at ${x + wayX}, ${y + wayY} is outside of \`within\``, 'move it, or make `within` larger')
}

/** It may touch the edge, and sums are not exact. */
const ROUNDED = 1e-6

/** As a block without rounding, an area can say how far a point is from its edge. */
const areaOf = (corners: readonly XY[]): Block => ({ is: 'block', corners, round: 0, bottom: -Infinity, top: Infinity })

/** Chosen. An axis that leans less than this, as a sine, is meant to be straight up. */
const LEAST_LEAN = 0.01

/** In balls. The solver divides by it, and by the inertia, which is the smallest for the smallest ball. */
function checkMass(who: string, name: string, mass: number): void {
  if (!(mass > 0) || !Object.values(sizeInSolver(LEAST_RADIUS, mass)).every(canUse))
    no(
      'bad-input',
      who,
      mass > 0 ? `its ${name} ${mass} is too far from 1 to calculate with` : `its ${name} is ${mass}`,
      'use more than 0: 1 is a normal steel ball',
    )
}

/** After `checkSolid`. Sizes and masses that are normal one by one can still be too small or too large together. */
export function checkMover(who: string, mover: Mover): void {
  if (!Object.values(mover).every((value) => typeof value !== 'number' || canUse(value)))
    no('bad-input', who, 'it is too small, too large, too light, or too heavy to calculate its motion', 'lengths are in mm, and masses count in steel balls') // prettier-ignore
  if (Math.max(Math.abs(mover.low), Math.abs(mover.high)) > FAR)
    no('bad-input', who, 'one of its stops is more than 150 million turns away', 'leave out `stops`, so that it turns freely')
}

/** Of a solid that balls push or turn. */
function checkBrake(who: string, name: string, brake: number): void {
  if (!(brake >= 0 && brake <= 1))
    no(
      'bad-input',
      who,
      `${name} is ${brake}`,
      'use 0 to 1: it is a share of its weight, and 0.1 stops it from 1 m/s in a second',
    )
}

export function checkMotionKind(who: string, { is }: { readonly is: string }): void {
  if (!['turn', 'slide', 'hinge', 'carried', 'pushed'].includes(is))
    no('bad-input', who, `nobody knows the motion "${is}"`, 'use turn, slide, hinge, carried, or pushed')
}

function checkMotion(who: string, motion: NonNullable<Solid['motion']>): void {
  checkMotionKind(who, motion)
  checkFields(who, motion.is, motion)
  if (motion.is === 'carried') return checkVector(who, 'its middle', motion.at)
  if (motion.is === 'pushed') {
    const { at, mass, brake, within } = motion
    checkVector(who, 'its middle', at)
    checkMass(who, 'mass', mass)
    checkBrake(who, 'brake', brake)
    return checkOutline(who, 'within', 'the area `within`', within, 'take a smaller area without one')
  }
  const direction = motion.is === 'slide' ? motion.along : motion.axis
  if (direction) {
    checkVector(who, 'its direction', direction)
    const length = lengthOf(direction)
    if (Math.abs(length - 1) > 0.001)
      no(
        'bad-input',
        who,
        `its direction is ${length.toFixed(3)} long`,
        length > 0 ? 'divide it by its length, so that it is 1 long' : 'give a direction that is 1 long: a 1, and 0 for the rest',
      )
  }
  if (motion.is === 'slide') return
  checkVector(who, 'the place of its axis', motion.at)
  if (motion.is !== 'hinge') return
  const { stops, tipSpeed, tipMass = 1, tipBrake, hang = 0 } = motion
  if (stops?.some((stop) => typeof stop !== 'number'))
    no('bad-input', who, 'one of its two stops is no number', 'give a rest and an end in degrees')
  if (stops ? stops.length !== 2 || stops[0] === stops[1] : tipSpeed)
    no('bad-input', who, 'its two stops are the same or missing', 'give a rest and an end in degrees')
  if (tipBrake !== undefined) checkBrake(who, 'tipBrake', tipBrake)
  checkShare(who, 'hang', hang)
  if (hang && lengthOf(cross(motion.axis ?? [0, 0, 1], [0, 0, 1])) < LEAST_LEAN)
    no('bad-input', who, 'it has `hang`, but its axis is straight up, so no side is below it', 'give it a level `axis`, such as [1, 0, 0], or leave out `hang`') // prettier-ignore
  checkMass(who, 'tipMass', tipMass)
  if (!tipSpeed) return
  const other = tipBrake ? 'tipBrake' : hang ? 'hang' : null
  if (other)
    no(
      'bad-input',
      who,
      `it has a coil and a \`${other}\``,
      `leave out \`${other}\`: \`tipSpeed\` already says how fast it arrives, or leave out \`tipSpeed\``,
    )
  checkFields(who, 'tipSpeed', tipSpeed)
  for (const name of ['up', 'down'] as const) {
    const speed = tipSpeed[name] ?? tipSpeed.up
    if (speed <= 0)
      no('bad-input', who, `tipSpeed.${name} is ${speed}`, 'use more than 0, or leave tipSpeed out for a gate without a coil')
    if (speed > limits.solidSpeed)
      no('bad-input', who, `tipSpeed.${name} is ${speed} m/s`, `use at most ${limits.solidSpeed} m/s`)
  }
}

export function checkState(who: string, kind: 'ball' | 'place', ball: BallState): void {
  checkFields(who, kind, ball)
  checkVector(who, 'at', ball.at)
  for (const name of ['velocity', 'spin'] as const) if (ball[name] !== undefined) checkVector(who, name, ball[name])
}

export function checkBall(who: string, ball: NewBall): void {
  checkObject(who, 'it', ball)
  checkOwned(who, 'ball', ball)
  const { gravity, bounce, grip, ignores, ...rest } = ball
  checkOwn(who, { gravity, bounce, grip, ignores })
  checkState(who, 'ball', rest as NewBall)
  checkSize(who, ball)
}

export function checkChange(who: string, to: BallSize & OwnValues): void {
  checkObject(who, 'its change', to)
  checkOwned(who, 'change', to)
  const { gravity, bounce, grip, ignores, ...size } = to
  checkOwn(who, { gravity, bounce, grip, ignores })
  checkFields(who, 'change', size)
  checkSize(who, size)
}

function checkOwn(
  who: string,
  { gravity, bounce = 1, grip = 1, ignores = [] }: { [name in keyof OwnValues]: OwnValues[name] | undefined },
): void {
  checkShare(who, 'bounce', bounce)
  checkShare(who, 'grip', grip)
  if (!Array.isArray(ignores) || !ignores.every((tag) => typeof tag === 'string'))
    no('bad-input', who, '`ignores` is not a list of tags', "give a list such as ['ghost'], and '' for balls without a tag")
  if (gravity === undefined || gravity === null) return
  checkVector(who, 'its gravity', gravity)
}

/** A smaller radius can only be meant in meters. */
const LEAST_RADIUS = 0.5

function checkSize(who: string, { radius, mass }: BallSize): void {
  if (mass !== undefined) checkMass(who, 'mass', mass)
  if (radius !== undefined && radius < LEAST_RADIUS)
    no(
      'bad-input',
      who,
      `its radius is ${radius} mm`,
      `use at least ${LEAST_RADIUS}: lengths are in mm, and a steel ball has 13.5`,
    )
  if (radius !== undefined) checkRadius(who, radius)
}

/** Two grounds on each other would give one place two numbers. `others` are the solids that stay. */
export function checkGrounds(solid: Solid | Sensor, others: readonly (Solid | Sensor)[]): void {
  if (!isGround(solid)) return
  const other = others.find((one) => isGround(one) && doOverlap(solid, one))
  if (other) no('bad-input', solid.id, `this ground lies on the ground ${other.id}`, 'let them touch, but not overlap')
}

/** Grounds with rounded corners overlap by so much, in mm. It is harmless, because the first one counts there. */
const TOUCH = 0.1

/** Do two grounds have more than an edge in common? */
function doOverlap(one: Solid | Sensor, other: Solid | Sensor): boolean {
  const floorsOf = ({ shapes }: Solid | Sensor): Floor[] => shapes.filter((shape): shape is Floor => shape.is === 'floor')
  return floorsOf(one).some((a) => floorsOf(other).some((b) => a.z === b.z && !isApart(a, b) && !isApart(b, a)))
}

/** A pushed solid slides on a level table and never rises, so a bend in its area would be neither a floor nor a wall for it. */
export function checkBends(solid: Solid | Sensor, others: readonly (Solid | Sensor)[]): void {
  for (const other of others)
    for (const [block, road] of [
      [solid, other],
      [other, solid],
    ] as const) {
      if (block.motion?.is !== 'pushed' || road.motion?.is === 'pushed') continue
      const heights = heightsOf(block.shapes[0] as Block)
      const area = boxOf(block.motion.within.flatMap(([x, y]) => heights.map((z): XYZ => [x, y, z])))
      const reachesBend = (shape: Shape): boolean =>
        shape.is === 'road' &&
        !!shape.pieces &&
        stopsOf(shape, FINE).some((to, i, stops) => {
          const from = stops[i - 1]
          if (!from || from.slope === to.slope) return false
          const { low, high } = boxOf(withRoom([from, to].flatMap((stop) => cornersAt(shape, stop))))
          // Nobody knows where a road that moves will be.
          return road.motion || low.every((x, k) => x < area.high[k]! && high[k]! > area.low[k]!)
        })
      if (road.shapes.some(reachesBend))
        no('bad-input', solid.id, `${block.id} could be pushed against a bend of a road of ${road.id}`, 'make its `within` smaller, or build this road along a `path`') // prettier-ignore
    }
}

/** Outlines without a dent do not overlap if one has an edge with the other one completely behind it. */
function isApart({ outline }: Floor, other: Floor): boolean {
  return outline.some(([x, y], i) => {
    const next = outline[(i + 1) % outline.length]!
    const length = lengthOf([next[0] - x, next[1] - y, 0])
    const behind = (points: readonly (XY | XYZ)[]): number[] =>
      points.map((point) => cross([next[0] - x, next[1] - y, 0], [point[0] - x, point[1] - y, 0])[2] / length)
    const own = behind(outline)
    const isLeft = Math.max(...own) > -Math.min(...own)
    return behind(other.outline).every((side) => (isLeft ? side < TOUCH : side > -TOUCH))
  })
}
