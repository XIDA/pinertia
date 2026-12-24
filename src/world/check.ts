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
import { bendsOf } from './box.ts'
import { distanceTo } from './distance.ts'
import {
  cornersOf,
  heightsOf,
  isGround,
  trianglesOf,
  type Arc,
  type Block,
  type Floor,
  type PathRoad,
  type PieceRoad,
  type Wall,
} from './geometry.ts'
import { limits } from '../base/limits.ts'
import { no, type ErrorCode } from '../base/errors.ts'
import { RADIANS } from '../base/math.ts'
import { LEAST_FAST } from '../base/rubber.ts'
import { jointsOf, leftOf } from './pieces.ts'
import { cross, dot, lengthOf, minus, plus, times } from '../base/vectors.ts'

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
  pushed: 'is at weight brake within',
  hinge: 'is at axis? stops tipSpeed? tipWeight?',
  tipSpeed: 'up down?',
  size: 'radius? mass? gravity?',
  ball: 'at velocity? spin? radius? mass? tag? gravity?',
}

const TEXTS = /^(id|is|tag)$/
/** Lists, objects, functions, and yes or no. Everything else is one number. */
const OTHERS =
  /^(shapes|bounce|motion|sensor|kick|decide|path|at|corners|outline|pieces|axis|along|letsGo|within|stops|tipSpeed|velocity|spin|gravity)$/

function checkFields(who: string, kind: string, given: object): void {
  const names = FIELDS[kind]!.split(' ')
  const known = names.map((name) => name.replace('?', ''))
  for (const [name, value] of Object.entries(given)) {
    if (value !== undefined && !known.includes(name))
      no('bad-input', who, `"${kind}" has no field "${name}"`, `use only ${known.join(', ')}`)
    const isText = typeof value === 'string'
    if (value && typeof value !== 'number' && !(isText ? TEXTS : OTHERS).test(name))
      no(
        'bad-input',
        who,
        `"${name}" of "${kind}" is ${isText ? `the text "${value}"` : 'no number'}`,
        'give a number without quotes',
      )
    if (value !== undefined && !isFinite(value))
      no('bad-input', who, `"${name}" of "${kind}" holds something that is not a normal number`, 'use finite numbers')
  }
  for (const name of names) {
    if (!name.endsWith('?') && (given as Record<string, unknown>)[name] === undefined)
      no('bad-input', who, `"${kind}" needs "${name}"`, `add ${name}`)
  }
}

function isFinite(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value))
    return value.length > 0 && Array.from(value).every((item) => item !== undefined && typeof item !== 'string' && isFinite(item))
  return value !== null
}

export function checkVector(who: string, what: string, v: XYZ, code: ErrorCode = 'bad-input'): void {
  const isVector = Array.isArray(v) && v.length === 3 && Array.from(v).every((x) => Number.isFinite(x))
  if (!isVector) no(code, who, `${what} is not three normal numbers`, 'give x, y, z')
}

/** A text such as 'false' would count as true. */
export function checkSwitch(who: string, what: string, on: boolean): void {
  if (typeof on !== 'boolean') no('bad-input', who, `${what} is ${on}`, 'use true or false')
}

/** A question about a place: 0 asks for a point. */
export function checkQuestion(who: string, at: XYZ, radius: Mm): void {
  checkVector(who, 'the place', at)
  if (!(radius >= 0 && radius < Infinity)) no('bad-input', who, `the radius is ${radius}`, 'use 0 or more')
}

/** What two balls do when they hit each other. */
export function checkBallHits(name: 'ballBounce' | 'ballGrip', share: number): void {
  if (!(share >= 0 && share <= 1)) no('bad-input', name, `it is ${share}`, 'use a share from 0 to 1')
}

export function checkSolid(solid: Solid | Sensor): void {
  const who = solid?.id
  if (typeof who !== 'string' || !who) no('bad-input', 'A solid', 'it has no id', 'give it a unique name')
  if (!Array.isArray(solid.shapes) || solid.shapes.length === 0)
    no('bad-input', who, 'it has no shapes', 'give a list with at least one shape')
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
  for (const shape of solid.shapes) checkShape(who, shape)
  if (solid.sensor) checkSensor(solid)
  if (solid.motion) checkMotion(who, solid.motion)
  if (solid.motion?.is === 'pushed' || solid.shapes.some(({ is }) => is === 'block')) checkPushed(solid)
  const other = solid.motion?.is === 'carried' && solid.shapes.find(({ is }) => is !== 'wall')
  if (other) no('bad-input', who, `a carried solid cannot have the shape ${other.is}`, "build its outline from the shape 'wall'")
}

function checkShare(who: string, name: string, share: number): void {
  if (!(share >= 0 && share <= 1)) no('bad-input', who, `${name} is ${share}`, 'use a share from 0 to 1')
}

function checkKick(who: string, kick: Kick, decide: unknown): void {
  if (decide) no('bad-input', who, 'it has `kick` and `decide`', 'leave out `kick`, and let `decide` answer its speed')
  if (typeof kick !== 'number') checkFields(who, 'kick', kick)
  for (const [name, speed] of Object.entries(typeof kick === 'number' ? { kick } : kick))
    if (!(speed >= 0)) no('bad-input', who, `${name} is ${speed}`, 'use a speed from 0 on in m/s')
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
      `use at least a fifth of slow for fast, here ${Number(least.toFixed(3))}`,
    )
}

export function checkPlace(who: string, { at, angle }: Pose): void {
  checkLength(who, 'at', at, 2)
  if (![...at, angle].every((value) => Number.isFinite(value)))
    no('bad-input', who, `its new place is ${at.join(', ')}, turned by ${angle}`, 'use normal numbers')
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
  if (shapes.some(({ is }) => is !== 'floor'))
    no(
      'bad-input',
      id,
      'a sensor with a `brake` is a ground, and it has a shape that is no floor',
      "use only the shape 'floor', or leave out `brake`",
    )
  if (shapes.some((shape) => shape.is === 'floor' && shape.z === undefined))
    no(
      'bad-input',
      id,
      'a ground lies level, and each of its corners has an own height',
      'give corners of x, y, and one `z` for all',
    )
  if (motion) no('bad-input', id, 'a ground cannot move', 'remove `motion`')
}

function checkShape(who: string, shape: Shape): void {
  if (!['wall', 'arc', 'road', 'floor', 'block'].includes(shape?.is))
    no('bad-input', who, `nobody knows the shape "${shape?.is}"`, 'use wall, arc, road, floor, or block')
  if (shape.is === 'road') return checkRoad(who, shape)
  checkFields(who, shape.is, shape)
  if (shape.is === 'floor') checkFloor(who, shape)
  else checkUpright(who, shape)
}

function checkUpright(who: string, shape: Wall | Arc | Block): void {
  const [name, size] = shape.is === 'block' ? ['round', shape.round] : ['thick', shape.thick]
  if (size <= 0) no('bad-input', who, `${name} of the ${shape.is} is ${size}`, 'use more than 0')
  const [low, high] = heightsOf(shape)
  if (high <= low)
    no('bad-input', who, `the ${shape.is} ends at height ${high} and starts at ${low}`, 'make `top` larger than `bottom`')
  if (shape.is === 'block') return checkCorners(who, shape)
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
}

function checkLength(who: string, name: string, point: readonly number[], length: number): void {
  if (!Array.isArray(point) || point.length !== length || point.some((value) => typeof value !== 'number'))
    no('bad-input', who, `"${name}" needs ${length} numbers for each point`, `give ${length === 2 ? 'x, y' : 'x, y, z'}`)
}

/** A road says where it goes in one of two ways. */
export function checkRoad(who: string, road: Road): void {
  if (road?.is !== 'road') no('bad-input', who, 'it is no road', "give a shape with is: 'road'")
  const inPieces = ['at', 'angle', 'slope', 'pieces'].filter(
    (name) => (road as unknown as Record<string, unknown>)[name] !== undefined,
  )
  const repair = 'use `path` alone, or `at`, `angle`, and `pieces` without it'
  if (road.path && inPieces.length > 0) no('bad-input', who, `the road has a \`path\` and also ${inPieces.join(', ')}`, repair)
  if (!road.path && inPieces.length === 0) no('bad-input', who, 'nobody knows where the road goes', repair)
  checkFields(who, road.path ? 'road' : 'road in pieces', road)
  if (road.path) checkPath(who, road)
  else checkPieces(who, road)
}

function checkPath(who: string, road: PathRoad): void {
  const { path, width, side } = road
  if (width <= 0) no('bad-input', who, `width of the road is ${width}`, 'use more than 0')
  if (side < 0) no('bad-input', who, `side of the road is ${side}`, 'use 0 or more')
  if (path.length < 2) no('bad-input', who, 'a road needs at least two points', 'add a point')
  path.forEach((point) => checkLength(who, 'path', point, 3))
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
    if (cross(minus(b, a), minus(c, a))[2] > 0.01) continue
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
const LENGTHS = ['go', 'radius', 'width', 'side']

function checkSizes(who: string, what: string, sizes: object): void {
  for (const [name, size] of Object.entries(sizes)) {
    const wrong = (fix: string): never => no('bad-input', who, `${name} of ${what} is ${size}`, fix)
    if (LENGTHS.includes(name) && size < LEAST) wrong(`use at least ${LEAST}`)
    if ([size].flat(2).some((value) => Math.abs(value) > MOST)) wrong(`use at most ${MOST}`)
  }
}

function checkPieces(who: string, road: PieceRoad): void {
  const { at, angle, slope = 0, side, pieces } = road
  let { width } = road
  checkLength(who, 'at', at, 3)
  checkSizes(who, 'the road', { at, angle, slope, width, side: side || LEAST })
  if (!Array.isArray(pieces)) no('bad-input', who, 'pieces of the road is no list', 'give a list such as [{ go: 100 }]')
  pieces.forEach((piece: RoadPiece, i) => {
    const it = `piece ${i} of the road`
    if (typeof piece !== 'object' || piece === null || 'go' in piece === 'up' in piece)
      return no('bad-input', who, `${it} is not one of the two kinds`, 'use { go: mm }, or { up: degrees, radius: mm }')
    checkFields(who, 'go' in piece ? 'go' : 'up', piece)
    checkSizes(who, it, piece)
    const before = width
    width = piece.width ?? width
    if ('go' in piece) return
    const { up, radius, shift = 0 } = piece
    if (Math.abs(up) > 360 || Math.abs(up) * RADIANS * radius < LEAST)
      no('bad-input', who, `${it} bends by ${up} degrees`, `use -360 to 360, and at least ${LEAST} mm of floor`)
    if (up > 0 && side >= radius)
      no('bad-input', who, `its walls are ${side} high, and ${it} has a radius of ${radius}, so they meet in the middle`, 'use a larger radius, or a smaller side') // prettier-ignore

    // The search for the nearest place of an edge or wall that also goes to the side needs a bend that is not almost a line.
    const most = (Math.abs(up) * RADIANS * (up > 0 ? radius - side : radius)) / 2
    const wider = Math.abs(width - before) / 2
    if (Math.abs(shift) + wider > most)
      no('bad-input', who, `an edge of ${it} goes ${Math.abs(shift) + wider} mm to a side, too much for this bend`, `use a larger radius${most - wider < 1 ? '' : `, or a shift of at most ${Math.floor(most - wider)}`}`) // prettier-ignore
  })
  checkLoops(who, road)
}

/** Chosen, in mm, seen from the side. A loop comes back to the same place if it ends as near as this. */
const SAME_PLACE = 1

/** Only a road that is nothing but a closed drum may end on its own start. */
function checkLoops(who: string, road: PieceRoad): void {
  const joints = jointsOf(road)
  const [first, last] = [joints[0]!, joints.at(-1)!]
  const isClosed = lengthOf(minus(last.at, first.at)) < LEAST && first.width === last.width
  if (isClosed && Math.abs(last.slope - first.slope) < 540) return
  joints.forEach((end, j) =>
    joints.slice(0, j).forEach((start, i) => {
      const way = minus(end.at, start.at)
      const aside = dot(way, leftOf(road))
      const least = (start.width + end.width) / 2
      if (Math.abs(end.slope - start.slope) < 180 || lengthOf(plus(way, leftOf(road), -aside)) > SAME_PLACE) return
      if (Math.abs(aside) > least - LEAST) return
      no('bad-input', who, `piece ${j - 1} of the road ends ${Number(Math.abs(aside).toFixed(3))} mm beside the start of piece ${i}, so this loop runs into itself`, `give its bends a shift of at least ${least} in all, or below -${least}`) // prettier-ignore
    }),
  )
}

/** Chosen, in mm. A corner that is farther from the plane of the others is a mistake. Less comes from rounding, and nobody sees the edge. */
const SAME_PLANE = 0.1

function checkFloor(who: string, floor: Floor): void {
  const { outline, z } = floor
  if (z !== undefined) return checkOutline(who, 'outline', 'the outline of a floor', outline, 'build it from several floors')
  if (outline.some((point) => (point as XY | XYZ).length === 2))
    no(
      'bad-input',
      who,
      'nobody knows how high the floor is',
      'add `z`, or give each corner of a floor that leans an own height as x, y, z',
    )
  outline.forEach((point) => checkLength(who, 'outline', point, 3))
  checkSizes(who, 'the floor', { outline })
  const corners = cornersOf(floor)
  const first = corners[0]!
  // The normal of an outline without a dent is the sum of all its turns, also if some corners lie on one line.
  const normal = corners.reduce<XYZ>(
    (sum, corner, i) => {
      const [x, y, up] = cross(minus(corner, first), minus(corners[(i + 1) % corners.length]!, first))
      return [sum[0] + x, sum[1] + y, sum[2] + up]
    },
    [0, 0, 0],
  )
  const flat = times(normal, 1 / lengthOf(normal))
  corners.forEach((corner, i) => {
    const beside = Math.abs(dot(minus(corner, first), flat))
    if (beside > SAME_PLANE)
      no('bad-input', who, `corner ${i} of the floor lies ${beside.toFixed(3)} mm beside the plane of the others`, 'move it there, or build the floor from several floors of three corners') // prettier-ignore
  })
  // Seen from the side where it looks largest, its corners keep their order and get no new dent.
  const [a, b, c] = normal.map(Math.abs) as [number, number, number]
  const [i, j] = c >= a && c >= b ? [0, 1] : a >= b ? [1, 2] : [0, 2]
  const seen = corners.map((corner): XY => [corner[i]!, corner[j]!])
  checkOutline(who, 'outline', 'the outline of a floor', seen, 'build it from several floors')
}

/** An outline must turn to the same side at every point, and only once around. */
function checkOutline(who: string, field: string, what: string, outline: readonly XY[], ifDent: string): void {
  outline.forEach((point) => checkLength(who, field, point, 2))
  const ways = outline.map(([x, y], i): XYZ => {
    const next = outline[(i + 1) % outline.length]!
    return [next[0] - x, next[1] - y, 0]
  })
  let side = 0
  let rounds = 0
  ways.forEach((way, i) => {
    const next = ways[(i + 1) % ways.length]!
    const turn = Math.sign(cross(way, next)[2])
    if (turn === 0 && dot(way, next) <= 0)
      no('bad-input', who, `${what} turns back on itself`, 'remove the point on the way back')
    if (side && turn && turn !== side) no('bad-input', who, `${what} has a dent`, ifDent)
    side ||= turn
    if (way[1] <= 0 !== next[1] <= 0) rounds++
  })
  if (side === 0) no('bad-input', who, `${what} has no area`, 'give at least three points that are not on one line')
  if (rounds > 2) no('bad-input', who, `${what} crosses itself`, 'give the points in the order of the edge')
}

/** In mm. Corners that are closer together are one corner, given twice. */
const LEAST_SIDE = 0.01

function checkCorners(who: string, { corners, round: r }: Block): void {
  corners.forEach((point) => checkLength(who, 'corners', point, 2))
  // At the tip of a corner without rounding, no direction is the right one.
  if (r <= 0) no('bad-input', who, `round of the block is ${r}`, 'use more than 0: 0.05 mm looks sharp')
  corners.forEach(([x, y], i) => {
    const [nextX, nextY] = corners[(i + 1) % corners.length]!
    if (corners.length > 1 && lengthOf([nextX - x, nextY - y, 0]) < LEAST_SIDE)
      no('bad-input', who, `corner ${i} of the block and the next one are at the same place`, 'remove one of them')
  })
  if (corners.length > 2)
    checkOutline(
      who,
      'corners',
      'the block',
      corners,
      'leave out the corner in the dent: its body has none, and only its picture may',
    )
}

function checkPushed({ id, shapes, motion, sensor }: Solid | Sensor): void {
  if (motion?.is !== 'pushed')
    return no('bad-input', id, "a block is only for the motion 'pushed'", "build other solids from the shape 'wall'")
  if (sensor) no('bad-input', id, 'a sensor cannot be pushed', "use 'turn' or 'slide'")
  const [block] = shapes
  if (shapes.length !== 1 || block?.is !== 'block')
    return no(
      'bad-input',
      id,
      'a pushed solid needs exactly one shape, a block',
      "draw its outer edge with { is: 'block', corners, round, bottom, top }",
    )
  checkWithin(id, block, motion.within, [0, 0])
}

/** The edge of its area only stops it from the inside. `way` is how far the block is from where it is drawn. */
export function checkWithin(who: string, { corners, round: r }: Block, within: readonly XY[], [wayX, wayY]: XY): void {
  const toEdge = distanceTo([areaOf(within)])
  for (const [x, y] of corners)
    if (toEdge([x + wayX, y + wayY, 0]) > ROUNDED - r)
      no('bad-input', who, `its corner at ${x + wayX}, ${y + wayY} is outside of \`within\``, 'move it, or make `within` larger')
}

/** It may touch the edge, and sums are not exact. */
const ROUNDED = 1e-6

/** As a block without rounding, an area can say how far a point is from its edge. */
const areaOf = (corners: readonly XY[]): Block => ({ is: 'block', corners, round: 0, bottom: -Infinity, top: Infinity })

function checkMotion(who: string, motion: NonNullable<Solid['motion']>): void {
  if (!['turn', 'slide', 'hinge', 'carried', 'pushed'].includes(motion.is))
    no('bad-input', who, `nobody knows the motion "${motion.is}"`, 'use turn, slide, hinge, carried, or pushed')
  checkFields(who, motion.is, motion)
  if (motion.is === 'carried') return checkVector(who, 'its middle', motion.at)
  if (motion.is === 'pushed') {
    const { at, weight, brake, within } = motion
    checkVector(who, 'its middle', at)
    if (weight <= 0) no('bad-input', who, `it weighs as much as ${weight} balls`, 'use more than 0')
    if (brake < 0 || brake > 1)
      no(
        'bad-input',
        who,
        `brake is ${brake}`,
        'use 0 to 1: it is a share of its weight, and 0.1 stops it from 1 m/s in a second',
      )
    return checkOutline(who, 'within', 'the area `within`', within, 'take a smaller area without one')
  }
  const direction = motion.is === 'slide' ? motion.along : motion.axis
  if (direction) {
    checkVector(who, 'its direction', direction)
    const length = lengthOf(direction)
    if (Math.abs(length - 1) > 0.001)
      no('bad-input', who, `its direction is ${length.toFixed(3)} long`, 'divide it by its length, so that it is 1 long')
  }
  if (motion.is === 'slide') return
  checkVector(who, 'the place of its axis', motion.at)
  if (motion.is !== 'hinge') return
  const { stops, tipSpeed, tipWeight = 1 } = motion
  if (stops.length !== 2 || stops[0] === stops[1])
    no('bad-input', who, 'its two stops are the same or missing', 'give a rest and an end in degrees')
  if (tipWeight <= 0) no('bad-input', who, `tipWeight is ${tipWeight}`, 'use more than 0, or leave it out: 0.2 is normal')
  if (!tipSpeed) return
  checkFields(who, 'tipSpeed', tipSpeed)
  for (const name of ['up', 'down'] as const) {
    const speed = tipSpeed[name] ?? tipSpeed.up
    if (speed <= 0)
      no('bad-input', who, `tipSpeed.${name} is ${speed}`, 'use more than 0, or leave tipSpeed out for a gate without a coil')
    if (speed > limits.solidSpeed)
      no('bad-input', who, `tipSpeed.${name} is ${speed} m/s`, `use at most ${limits.solidSpeed} m/s`)
  }
}

export function checkBall(who: string, ball: BallState | NewBall): void {
  if (!ball) no('bad-input', who, `it is ${ball}`, 'give an object with at least `at`')
  const { gravity, bounce, grip, ignores, ...rest } = ball as OwnValues
  checkOwn(who, { gravity, bounce, grip, ignores })
  checkFields(who, 'ball', rest)
  checkVector(who, 'at', ball.at)
  for (const name of ['velocity', 'spin'] as const) if (ball[name] !== undefined) checkVector(who, name, ball[name])
  checkSize(who, ball as BallSize)
}

export function checkChange(who: string, { gravity, bounce, grip, ignores, ...size }: BallSize & OwnValues): void {
  checkOwn(who, { gravity, bounce, grip, ignores })
  checkFields(who, 'size', size)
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
  if (radius !== undefined && radius < LEAST_RADIUS)
    no(
      'bad-input',
      who,
      `its radius is ${radius} mm`,
      `use at least ${LEAST_RADIUS}: lengths are in mm, and a steel ball has 13.5`,
    )
  if (mass !== undefined && mass <= 0) no('bad-input', who, `its mass is ${mass}`, 'use more than 0: 1 is a normal steel ball')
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
  const isPushed = solid.motion?.is === 'pushed'
  for (const other of others) {
    if (isPushed === (other.motion?.is === 'pushed')) continue
    const [block, road] = isPushed ? [solid, other] : [other, solid]
    if (block.motion?.is !== 'pushed') continue
    if (road.motion && bendsOf(road.shapes).length > 0)
      no('bad-input', solid.id, `balls push ${block.id}, and ${road.id} moves and has a road with a bend`, 'build this road along a `path`') // prettier-ignore
    if (reachesBend(block.shapes[0] as Block, block.motion.within, road.shapes))
      no('bad-input', solid.id, `${block.id} could be pushed against a bend of a road of ${road.id}`, 'make its `within` smaller, or move the road') // prettier-ignore
  }
}

function reachesBend(block: Block, outline: readonly XY[], shapes: readonly Shape[]): boolean {
  const [from, to] = heightsOf(block)
  return bendsOf(shapes).some(({ low, high }) => {
    const box: Floor = { is: 'floor', outline: [[low[0], low[1]], [high[0], low[1]], [high[0], high[1]], [low[0], high[1]]], z: 0 } // prettier-ignore
    const area: Floor = { is: 'floor', outline, z: 0 }
    return low[2] < to && high[2] > from && !isApart(area, box) && !isApart(box, area)
  })
}

/** Outlines without a dent do not overlap if one has an edge with the other one completely behind it. */
function isApart(one: Floor, other: Floor): boolean {
  const [outline, others] = [one, other].map(cornersOf) as [XYZ[], XYZ[]]
  return outline.some(([x, y], i) => {
    const next = outline[(i + 1) % outline.length]!
    const length = lengthOf([next[0] - x, next[1] - y, 0])
    const behind = (points: readonly XYZ[]): number[] =>
      points.map((point) => cross([next[0] - x, next[1] - y, 0], [point[0] - x, point[1] - y, 0])[2] / length)
    const own = behind(outline)
    const isLeft = Math.max(...own) > -Math.min(...own)
    return behind(others).every((side) => (isLeft ? side < TOUCH : side > -TOUCH))
  })
}
