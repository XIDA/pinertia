// One ball hits one part: bounce, push on the mover, following a curve, friction, and spin.

import { brakeRolling, brakeSpin, brakeUnder } from './brake.ts'
import { FAR, IN_LINE, TOUCH } from './constants.ts'
import { gapOfPart } from './contacts.ts'
import { keepEnergy, letHopEnd, outgoingSpeed, slip, slipFromTurn, timeToRoundEnd } from './curve.ts'
import { askGame, NORMAL_BOUNCE, PASS } from './ask-game.ts'
import { bouncedSpeed, correctionNow, impact, loosenessAt, pressedAt, pulledAt, restSpeedAt, speedToReport } from './impact.ts'
import { angle, dot, sinCos } from './math.ts'
import { across, comesBackWith, hopToward, rememberHop } from './hops.ts'
import { heldOf, lever, leverAt, seenFromPoint, seenSpeed } from './moving.ts'
import { findNest, nest } from './nest.ts'
import { copySurface, fills, pushAgainstWay, surface } from './shapes.ts'
import { gapThere } from './shape-touch.ts'
import { along as directions, answerTo, chooseAlong, push, solvePush, spinBall } from './push.ts'
import type { Ball, Mover, Part, SolverWorld } from './world.ts'

/** Speed of the ball along the surface, seen from the part. Shared by the functions of this file. */
export const along = { x: 0, y: 0, z: 0 }

/** No new object for each hit. */
const newSide = { ...surface }

/**
 * Does the ball roll from another side on this one, nearly in line? At the start of the step, the side before took what gravity pressed on it in the
 * whole step. But it carries the ball only until now, so along the new side, the ball would keep the speed of the old slope: too much or too little, by
 * up to half a step of the difference. Beside the lowest corner of a bowl, such errors can fall into step with the swing and make it larger.
 * This gives the ball the speed that it has in the middle of the step on the new side. Keeps `surface`.
 */
function changeSide(world: SolverWorld, ballId: number, partId: number): void {
  const ball = world.balls[ballId]!
  const { nx, ny, nz } = surface
  let isKept = false
  for (const contact of world.contacts) {
    if (contact.ball !== ballId || contact.part === partId || world.parts[contact.part]?.mover !== -1) continue
    if (!isKept) copySurface(surface, newSide)
    isKept = true
    if (gapOfPart(world, ball, contact) > TOUCH) continue
    const inLine = dot(nx, ny, nz, surface.nx, surface.ny, surface.nz)
    // If the ball goes away from it, it has left it already, and got its speed then.
    if (inLine < IN_LINE || dot(ball.vx, ball.vy, ball.vz, surface.nx, surface.ny, surface.nz) > TOUCH) continue
    const pressed = correctionNow(world, Math.min(0, dot(ball.ax, ball.ay, ball.az, surface.nx, surface.ny, surface.nz)), 0)
    ball.vx += pressed * (inLine * nx - surface.nx)
    ball.vy += pressed * (inLine * ny - surface.ny)
    ball.vz += pressed * (inLine * nz - surface.nz)
  }
  if (isKept) copySurface(newSide, surface)
}

/** `corner` is the one with which a shape touches the part. */
export function hitPart(world: SolverWorld, ballId: number, partId: number, corner: number): void {
  const ball = world.balls[ballId]!
  const part = world.parts[partId]!
  const mover = part.mover >= 0 ? world.movers[part.mover]! : null
  const d = gapThere(world, part, ball) + ball.radius
  // Nearly all hits are of the part that it lies on already. To search all contacts in each of them made a step of 100 balls 12% longer.
  if (!mover && !ball.outline && (ball.contactCount > 1 || ball.lastPart !== partId)) changeSide(world, ballId, partId)
  const isFilled = fills(part, ball.radius)
  if (isFilled && !mover) pushAgainstWay(part, ball.vx, ball.vy, ball.vz)
  findNest(world, part, ball)
  const { nx, ny, nz } = surface
  const { strength, rests, vx: restX, vy: restY, vz: restZ } = nest
  const { toBend } = surface
  // The push of a nest acts at the middle of the ball.
  const radius = strength > 0 ? 0 : ball.radius
  // A shape cannot roll, so grip would only stop it. Its brake does that.
  const grip = ball.outline ? 0 : part.friction * ball.grip + strength

  let rx = ball.vx
  let ry = ball.vy
  let rz = ball.vz
  let leverNormal = 0
  if (mover) {
    const below = strength > 0 ? 0 : d
    leverAt(mover, ball.x - nx * below, ball.y - ny * below, ball.z - nz * below)
    seenFromPoint(mover, lever.x, lever.y, lever.z, rx, ry, rz)
    rx = seenSpeed.x
    ry = seenSpeed.y
    rz = seenSpeed.z
    leverNormal = dot(lever.x, lever.y, lever.z, nx, ny, nz)
  }
  const vn = dot(rx, ry, rz, nx, ny, nz)

  // Part of the incoming speed only comes from following the curve. It is no impact.
  const bendSpeed = strength > 0 || isFilled ? 0 : outgoingSpeed(world, part, ball, d - ball.radius, rx, ry, rz)
  const comesBack = mover || part.curved ? comesBackWith(world, ball, partId, corner) : 0
  across.speed = 0
  const oldCurveSpeed = comesBack || (mover || ball.hopsOff.length === 0 ? 0 : hopToward(world, ball, nx, ny, nz))
  const acrossSpeed = across.speed
  const incoming = Math.min(0, vn + oldCurveSpeed)
  const pull = dot(ball.ax, ball.ay, ball.az, nx, ny, nz)
  // In the middle of a tick, the solver holds the true speed of a part. This much of it is still missing now.
  const missing = mover ? mover.acceleration * (world.now - mover.speedTime) : 0
  const correction = correctionNow(world, pull, -leverNormal * missing)
  const looseness = mover ? loosenessAt(mover, leverNormal, ball.carrierPart === partId && !ball.leftCarrier) : 0
  const restSpeed =
    restSpeedAt(world, ball, pull) + pressedAt(world, ballId, ball, partId) + (mover ? pulledAt(mover, leverNormal) : 0)
  const reported = speedToReport(world, -(incoming + correction), ball.carrierPart === partId, looseness, restSpeed)
  const answer = part.asksGame && vn < 0 ? askGame(world, ballId, partId, reported) : NORMAL_BOUNCE
  if (answer === PASS) return
  const isGivingWay = mover !== null && !mover.waiting && mover.inverseInertia > 0
  if (rests && answer === NORMAL_BOUNCE && !isGivingWay) {
    ball.vx -= restX
    ball.vy -= restY
    ball.vz -= restZ
    return
  }
  let out = 0
  if (answer >= 0) {
    out = Math.max(0, answer - correction)
    impact.bounced = true
  } else {
    out = bouncedSpeed(restSpeed, incoming, correction, part.bounce, part.loss, ball.bounce, looseness)
    if (mover) out = Math.min(out, mostOut(ball, vn, world.mostThrow))
  }
  const bounced = out
  const curveSpeed = impact.bounced ? Math.max(0, bendSpeed - out) : bendSpeed
  out += curveSpeed
  if (vn > out) {
    if (mover && ball.carrierPart === partId && !ball.leftCarrier) {
      leaveInside(ball, vn - out)
      letGo(ball)
    }
    return
  }

  slip.x = slip.y = slip.z = 0
  if (mover && !impact.bounced && strength === 0) slipFromTurn(world, mover, ball, radius)

  let inverseInertia = 0
  let canHold = false
  if (isGivingWay) {
    const realImpact = out > 0 && incoming < -world.noBounceSpeed
    canHold = !realImpact && mover.isFree
    const yields = realImpact || mover.isFree
    inverseInertia = yields ? mover.inverseInertia : yieldNow(mover, (out - vn) / ball.inverseMass, leverNormal)
  }
  if (mover) {
    ball.carrierPart = partId
    ball.carrierSpeed = curveSpeed
    ball.touchTime = world.time + world.now
    // After a bounce it does not lie on the part, even while it is still very close.
    ball.leftCarrier = impact.bounced
    const share = ball.inverseMass / (ball.inverseMass + leverNormal * leverNormal * inverseInertia)
    let rest = mover.on ? share * (leverNormal * missing - curveSpeed) : 0
    ball.pushEnds = false
    if (rest < 0 && toBend > 0 && !impact.bounced) {
      // The push of the tick ends at the round end, because a ball that gets there so fast hardly follows it. A touch gives half of the push of the tick, so in the middle, nothing is missing.
      const passed = timeToRoundEnd(mover, part, toBend) / (world.nextMotorTick - world.now)
      if (passed < 1) {
        rest *= 1 - 2 * passed
        ball.pushEnds = true
      }
    }
    ball.restX = rest * nx
    ball.restY = rest * ny
    ball.restZ = rest * nz
    letHopEnd(ball, curveSpeed)
    if (impact.bounced) {
      // Friction feels the true speed along the surface, too.
      rx -= missing * (lever.x - leverNormal * nx)
      ry -= missing * (lever.y - leverNormal * ny)
      rz -= missing * (lever.z - leverNormal * nz)
    }
  } else ball.lastPart = ball.outline ? -1 : partId
  if (part.curved) rememberHop(ball, partId, corner, Math.max(0, curveSpeed))
  if (
    mover &&
    inverseInertia > 0 &&
    pushMover(ball, mover, inverseInertia, rx, ry, rz, vn, out, grip, radius, canHold, curveSpeed > 0)
  )
    return

  const push = (out - vn) / ball.inverseMass
  along.x = rx - vn * nx
  along.y = ry - vn * ny
  along.z = rz - vn * nz
  ball.vx += push * ball.inverseMass * nx
  ball.vy += push * ball.inverseMass * ny
  ball.vz += push * ball.inverseMass * nz
  const wallStandsFirm = !mover || part.curved
  if (wallStandsFirm && (oldCurveSpeed > 0 || curveSpeed > 0)) {
    const ended = Math.min(oldCurveSpeed, -vn)
    // A hop comes on top of a bounce, and ends on top of an impact. So these are squares of sums, but without the pull of gravity in this step.
    const hitting = impact.bounced ? Math.max(0, -(incoming + correction)) : 0
    keepSpeedOnCurve(ball, part, mover, ended * (ended + 2 * hitting) - curveSpeed * (curveSpeed + 2 * bounced))
  }
  along.x -= slip.x
  along.y -= slip.y
  along.z -= slip.z
  // A ball that follows another curve does not press on this side of its channel. Only its hops end here, and they do not rub.
  const pressing = push - Math.max(0, Math.min(acrossSpeed, -vn)) / ball.inverseMass
  ball.rolls = rub(ball, grip * pressing, radius)
  if (radius === 0) return
  const brake = brakeUnder(ball, part)
  if (part.spinBrake > 0 || part.grounds.length > 0) brakeSpin(ball, part, nx, ny, nz, pressing, ball.rolls ? brake : 0)
  if (!ball.rolls) return
  if (brake > 0) brakeRolling(ball, brake * pressing, grip * pressing - rubbed.push)
}

/**
 * The ball has left the mover, for example over the round tip, and nothing pushed it after its last touch.
 * That touch gave it the speed of the middle of the tick. Now it gets the true speed of that moment.
 */
export function letGo(ball: Ball): void {
  ball.leftCarrier = true
  ball.carrierSpeed = 0
  ball.vx += ball.restX
  ball.vy += ball.restY
  ball.vz += ball.restZ
  ball.search = true
}

/**
 * The ball needs no push at the start of this tick, so it left the part in the last one: over the round tip, the push gets smaller until it is
 * nothing. Taken as even, this gives the moment when the push ended, and the true speed of the ball there. `rest` had that of its last touch.
 * tooFast: so much slower the ball would have to be to stay on the part.
 */
function leaveInside(ball: Ball, tooFast: number): void {
  if (ball.pushEnds) return
  const { nx, ny, nz } = surface
  const half = -dot(ball.restX, ball.restY, ball.restZ, nx, ny, nz)
  if (half <= 0) return
  // The push of a whole tick at its start. Up to the middle, the ball got `half`.
  const first = (8 * half + tooFast) / 3
  const share = 1 - (0.5 * first * first) / (first + tooFast) / half
  ball.restX *= share
  ball.restY *= share
  ball.restZ *= share
}

/**
 * The speed away from the part with which the ball gets exactly as fast as `most`, or stays as fast as it is if that is more. `vn` is
 * its speed toward the part now, seen from it. Without this, a ball between two parts that close on each other would get faster at each
 * bounce, without end.
 */
function mostOut(ball: Ball, vn: number, most: number): number {
  if (most === FAR) return FAR
  const { nx, ny, nz } = surface
  const own = dot(ball.vx, ball.vy, ball.vz, nx, ny, nz)
  const alongSquared = dot(ball.vx, ball.vy, ball.vz, ball.vx, ball.vy, ball.vz) - own * own
  const part = own - vn
  return Math.max(0, Math.max(Math.abs(own), Math.sqrt(Math.max(0, most * most - alongSquared))) - part)
}

/**
 * A hit on a part that gives way. (rx, ry, rz) is the speed of the ball seen from the touched point, vn its share across the surface.
 * False if friction would press the part into its stop: then the stop holds it, and it acts like a wall. canHold: the ball leans on a free part, so
 * the whole push, with its friction, counts against what the bearing can take in this step.
 */
function pushMover(
  ball: Ball,
  mover: Mover,
  inverseInertia: number,
  rx: number,
  ry: number,
  rz: number,
  vn: number,
  out: number,
  grip: number,
  radius: number,
  canHold: boolean,
  hops: boolean,
): boolean {
  const { nx, ny, nz } = surface
  chooseAlong(nx, ny, nz)
  const { ax, ay, az, bx, by, bz } = directions
  const leverN = dot(lever.x, lever.y, lever.z, nx, ny, nz)
  const leverA = dot(lever.x, lever.y, lever.z, ax, ay, az)
  const leverB = dot(lever.x, lever.y, lever.z, bx, by, bz)
  const easyAlong = ball.inverseMass + radius * radius * ball.inverseInertia
  let va = dot(rx - slip.x, ry - slip.y, rz - slip.z, ax, ay, az) - radius * dot(ball.wx, ball.wy, ball.wz, bx, by, bz)
  let vb = dot(rx - slip.x, ry - slip.y, rz - slip.z, bx, by, bz) + radius * dot(ball.wx, ball.wy, ball.wz, ax, ay, az)
  let pushed = 0
  let held = 0
  let before = mover.speed
  const energyBefore = (before * before) / inverseInertia
  if (canHold) {
    // Is it still after this push? Then it answers as if it stood firm.
    vn += before * leverN
    va += before * leverA
    vb += before * leverB
    answerTo.nn = ball.inverseMass
    answerTo.na = answerTo.nb = answerTo.ab = 0
    answerTo.aa = answerTo.bb = easyAlong
    solvePush(vn, va, vb, out, grip)
    pushed = mover.holdImpulse + before / inverseInertia - (push.n * leverN + push.a * leverA + push.b * leverB)
    held = heldOf(mover, pushed)
  }
  if (canHold && held === pushed) {
    mover.holdImpulse = held
    mover.speed = 0
  } else {
    if (canHold) {
      // The bearing rubs against the way that it turns after all pushes of this step. If that is another way now, the ball meets a slower part.
      before += (mover.holdImpulse - held) * inverseInertia
      vn -= before * leverN
      va -= before * leverA
      vb -= before * leverB
      mover.holdImpulse = held
    }
    answerTo.nn = ball.inverseMass + leverN * leverN * inverseInertia
    answerTo.na = leverN * leverA * inverseInertia
    answerTo.nb = leverN * leverB * inverseInertia
    answerTo.aa = easyAlong + leverA * leverA * inverseInertia
    answerTo.ab = leverA * leverB * inverseInertia
    answerTo.bb = easyAlong + leverB * leverB * inverseInertia
    solvePush(vn, va, vb, out, grip)
    const turn = -(push.n * leverN + push.a * leverA + push.b * leverB) * inverseInertia
    const speed = before + turn
    if ((restsHigh(mover) && turn > 0 && speed > 0) || (restsLow(mover) && turn < 0 && speed < 0)) return false
    mover.speed = speed
  }
  if (hops && (!mover.on || energyBefore === 0)) payForHop(ball, mover, energyBefore, radius)
  ball.rolls = push.a * push.a + push.b * push.b < 0.999 * grip * push.n * grip * push.n
  ball.vx += (push.n * nx + push.a * ax + push.b * bx) * ball.inverseMass
  ball.vy += (push.n * ny + push.a * ay + push.b * by) * ball.inverseMass
  ball.vz += (push.n * nz + push.a * az + push.b * bz) * ball.inverseMass
  spinBall(ball, radius)
  return true
}

/**
 * A hop off a turning part is only a way to follow it, see curve.ts, and must not bring energy from nothing. The push of a hop off the round
 * end of a gate goes through its axis, so it does not slow the gate, and a real one gets slower only when it has turned on a little. So
 * here the gate pays at once with its own speed. If that is not enough, the ball gets all of it. A coil that is on pays for the hops off its flipper.
 * had: twice the energy that the part had before the push.
 */
function payForHop(ball: Ball, mover: Mover, had: number, radius: number): void {
  const { nx, ny, nz } = surface
  const { ax, ay, az, bx, by, bz } = directions
  const { inverseMass, vx, vy, vz, wx, wy, wz } = ball
  const vn = dot(vx, vy, vz, nx, ny, nz)
  const va = dot(vx, vy, vz, ax, ay, az) - radius * dot(wx, wy, wz, bx, by, bz)
  const vb = dot(vx, vy, vz, bx, by, bz) + radius * dot(wx, wy, wz, ax, ay, az)
  const easyAlong = inverseMass + radius * radius * ball.inverseInertia
  const { n, a, b } = push
  const got = n * (2 * vn + n * inverseMass) + a * (2 * va + a * easyAlong) + b * (2 * vb + b * easyAlong)
  const most = (had - got) * mover.inverseInertia
  if (mover.speed * mover.speed <= most) return
  mover.speed = mover.speed < 0 ? -Math.sqrt(Math.max(0, most)) : Math.sqrt(Math.max(0, most))
  if (most >= 0) return
  push.n = Math.min(n, (Math.sqrt(vn * vn + had * inverseMass) - vn) / inverseMass)
  push.a = push.b = 0
}

/** Only then a stop holds the mover. One that another ball knocked away in this same moment is still at its stop, but nothing holds it there. */
const restsHigh = ({ position, high, speed }: Mover): boolean => position >= high && speed >= 0
const restsLow = ({ position, low, speed }: Mover): boolean => position <= low && speed <= 0

/**
 * How easily the mover gives way to this push of a ball that does not bounce: its inverse inertia, or 0 if it acts like a wall. A stop pushes
 * back as hard as it must, but only away from itself. The other way, only the motor holds the mover on its stop, with what is left of
 * its impulse for this step.
 */
export function yieldNow(mover: Mover, push: number, leverNormal: number): number {
  const { speed, inverseInertia, holdImpulse } = mover
  const turn = -push * leverNormal
  const high = restsHigh(mover)
  const low = restsLow(mover)
  if ((high && turn > 0) || (low && turn < 0)) return 0
  const needed = Math.abs(turn)
  if (!(high || low) || speed !== 0 || needed > holdImpulse) return inverseInertia
  mover.holdImpulse = holdImpulse - needed
  return 0
}

/** Following a curve costs no speed, seen from the middle of the curve. */
export function keepSpeedOnCurve(ball: Ball, part: Part | null, mover: Mover | null, rest: number): void {
  let cx = along.x
  let cy = along.y
  let cz = along.z
  if (part && mover && mover.kind === 'turn' && !mover.waiting && mover.speed !== 0) {
    // The middle of the curve moves too. `along` is seen from the touched point, so add the difference of both speeds.
    const { x: pointX, y: pointY, z: pointZ } = lever
    sinCos(mover.position)
    const lx = part.ox * angle.cos - part.oy * angle.sin
    const ly = part.ox * angle.sin + part.oy * angle.cos
    leverAt(
      mover,
      mover.ox + mover.xx * lx + mover.yx * ly + mover.zx * part.oz,
      mover.oy + mover.xy * lx + mover.yy * ly + mover.zy * part.oz,
      mover.oz + mover.xz * lx + mover.yz * ly + mover.zz * part.oz,
    )
    const { nx, ny, nz } = surface
    const ex = mover.speed * (pointX - lever.x)
    const ey = mover.speed * (pointY - lever.y)
    const ez = mover.speed * (pointZ - lever.z)
    const en = ex * nx + ey * ny + ez * nz
    lever.x = pointX
    lever.y = pointY
    lever.z = pointZ
    cx += ex - en * nx
    cy += ey - en * ny
    cz += ez - en * nz
  }
  const k = keepEnergy(cx * cx + cy * cy + cz * cz, rest)
  ball.vx += k * cx
  ball.vy += k * cy
  ball.vz += k * cz
  along.x += k * cx
  along.y += k * cy
  along.z += k * cz
}

/** How much rub() took. */
export const rubbed = { push: 0 }

/**
 * Friction at a contact that does not give way: takes away the sliding, but never with more than `most` impulse. It also spins the ball.
 * Below 0, it gives back friction of a push that was too strong. Tells if the sliding has ended.
 */
export function rub(ball: Ball, most: number, radius: number): boolean {
  const { nx, ny, nz } = surface
  let tx = along.x - (ball.wy * nz - ball.wz * ny) * radius
  let ty = along.y - (ball.wz * nx - ball.wx * nz) * radius
  let tz = along.z - (ball.wx * ny - ball.wy * nx) * radius
  const sliding = Math.sqrt(tx * tx + ty * ty + tz * tz)
  rubbed.push = 0
  if (sliding < 1e-12) return most > 0
  tx /= sliding
  ty /= sliding
  tz /= sliding
  const needed = sliding / (ball.inverseMass + radius * radius * ball.inverseInertia)
  const rubbing = Math.min(needed, most)
  rubbed.push = rubbing
  ball.vx -= rubbing * ball.inverseMass * tx
  ball.vy -= rubbing * ball.inverseMass * ty
  ball.vz -= rubbing * ball.inverseMass * tz
  const twist = rubbing * radius * ball.inverseInertia
  ball.wx += twist * (ny * tz - nz * ty)
  ball.wy += twist * (nz * tx - nx * tz)
  ball.wz += twist * (nx * ty - ny * tx)
  return needed <= most
}
