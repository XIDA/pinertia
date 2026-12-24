// A ball hits a shape that it can push, or two shapes hit each other: bounce and friction. A shape gives way only across the table.

import { askMeeting, letPass, NORMAL_BOUNCE, PASS } from './ask-game.ts'
import { pressedTogether, pullBetween } from './hit-balls.ts'
import { bouncedSpeed, correctionNow, impact, restSpeedOf, speedToReport } from './impact.ts'
import { dot } from './math.ts'
import type { Outline } from './outline.ts'
import { along, answerTo, chooseAlong, push, solvePush, spinBall } from './push.ts'
import { meet, meeting } from './shape-touch.ts'
import type { Ball, SolverWorld } from './world.ts'

/** How easily it gives way to a push whose direction has this height. */
export function easeOf(ball: Ball, nz: number): number {
  if (ball.held) return 0
  return ball.outline ? ball.inverseMass * (1 - nz * nz) : ball.inverseMass
}

/** The harder one decides, so that both hear the same and the order does not matter. */
export function harderOf({ outline: a }: Ball, { outline: b }: Ball): Outline {
  if (!a || !b) return (a ?? b)!
  if (a.bounce === b.bounce) return a.loss <= b.loss ? a : b
  return a.bounce > b.bounce ? a : b
}

/** Two shapes do not rub, because they cannot roll. */
export const frictionOf = (a: Ball, b: Ball): number => (a.outline && b.outline ? 0 : (a.outline ?? b.outline)!.friction)

export function hitShape(world: SolverWorld, firstId: number, secondId: number): void {
  const a = world.balls[firstId]!
  const b = world.balls[secondId]!
  meet(a, b)
  const { nx, ny, nz } = meeting
  const ease = easeOf(a, nz) + easeOf(b, nz)
  if (ease < 1e-9) return
  const movesA = a.held ? 0 : 1
  const movesB = b.held ? 0 : 1
  const rx = a.vx * movesA - b.vx * movesB
  const ry = a.vy * movesA - b.vy * movesB
  const rz = a.vz * movesA - b.vz * movesB
  const vn = dot(rx, ry, rz, nx, ny, nz)
  if (vn >= 0) return

  const correction = correctionNow(world, pullBetween(a, b, nx, ny, nz), 0)
  const restSpeed = restSpeedOf(world, pressedTogether(world, a, b, nx, ny, nz))
  const reported = speedToReport(world, Math.max(0, -(vn + correction)), false, 0, restSpeed)
  const answer = askMeeting(world, firstId, secondId, reported)
  if (answer === PASS) return letThrough(a, b)
  let out = answer - correction
  if (answer === NORMAL_BOUNCE) {
    const { bounce, loss } = harderOf(a, b)
    out = bouncedSpeed(restSpeed, vn, correction, bounce, loss, a.bounce * b.bounce, 0)
  } else impact.bounced = true
  out = Math.max(0, out)

  const friction = frictionOf(a, b) * (a.grip * b.grip)
  const [ball, shape, way] = a.outline ? [b, a, -1] : [a, b, 1]
  if (friction > 0 && !ball.held) return pushTogether(ball, shape, way, rx * way, ry * way, rz * way, vn, out, friction)
  const straight = (out - vn) / ease
  shove(a, straight * nx, straight * ny, straight * nz)
  shove(b, -straight * nx, -straight * ny, -straight * nz)
}

/**
 * Bounce and friction of a ball as one push, because on a slanted edge each changes the speed of the other: the shape gives way only
 * across the table. One after the other, they could add energy. (rx, ry, rz) is the speed of the ball seen from the shape, and `way`
 * turns `meeting` so that it points to the ball.
 */
function pushTogether(
  ball: Ball,
  shape: Ball,
  way: number,
  rx: number,
  ry: number,
  rz: number,
  vn: number,
  out: number,
  friction: number,
): void {
  const nx = meeting.nx * way
  const ny = meeting.ny * way
  const nz = meeting.nz * way
  chooseAlong(nx, ny, nz)
  const { ax, ay, az, bx, by, bz } = along
  const gives = shape.held ? 0 : shape.inverseMass
  const { radius } = ball
  const easyAlong = ball.inverseMass + radius * radius * ball.inverseInertia
  // The shape answers with what is left of a push without its height.
  answerTo.nn = ball.inverseMass + gives * (1 - nz * nz)
  answerTo.na = -gives * nz * az
  answerTo.nb = -gives * nz * bz
  answerTo.aa = easyAlong + gives * (1 - az * az)
  answerTo.ab = -gives * az * bz
  answerTo.bb = easyAlong + gives * (1 - bz * bz)
  const va = dot(rx, ry, rz, ax, ay, az) - radius * dot(ball.wx, ball.wy, ball.wz, bx, by, bz)
  const vb = dot(rx, ry, rz, bx, by, bz) + radius * dot(ball.wx, ball.wy, ball.wz, ax, ay, az)
  solvePush(vn, va, vb, out, friction)
  const x = push.n * nx + push.a * ax + push.b * bx
  const y = push.n * ny + push.a * ay + push.b * by
  const z = push.n * nz + push.a * az + push.b * bz
  shove(ball, x, y, z)
  shove(shape, -x, -y, -z)
  spinBall(ball, radius)
}

/** The ball is free of the shape from now on, until it has left it. Two shapes never pass each other. */
export function letThrough(a: Ball, b: Ball): void {
  const [ball, shape] = a.outline ? [b, a] : [a, b]
  letPass(ball, shape.outline!.owner)
}

function shove(ball: Ball, x: number, y: number, z: number): void {
  if (ball.held) return
  ball.vx += x * ball.inverseMass
  ball.vy += y * ball.inverseMass
  if (!ball.outline) ball.vz += z * ball.inverseMass
}
