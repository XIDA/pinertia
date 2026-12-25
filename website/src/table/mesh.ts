// Makes the picture of a solid from the same shapes that the engine uses, so what one sees is what a ball hits.
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, SphereGeometry, type Material } from 'three'
import type { Shape, Solid } from 'pinertia'

type Point = readonly [x: number, y: number, z: number]

/** What lies on top, what stands upright, and the floor of a road have different colors. */
const KINDS = ['top', 'side', 'bed'] as const
type Kind = (typeof KINDS)[number]

/** Collects triangles. */
class Triangles {
  private readonly kinds: Readonly<Record<Kind, { places: number[]; normals: number[] }>> = {
    top: { places: [], normals: [] },
    side: { places: [], normals: [] },
    bed: { places: [], normals: [] },
  }

  /** Four corners, turning left as seen from the front, with the normal of its first and of its second edge. */
  quad(kind: Kind, [a, b, c, d]: readonly [Point, Point, Point, Point], n0: Point, n1: Point = n0): void {
    this.kinds[kind].places.push(...a, ...b, ...c, ...a, ...c, ...d)
    this.kinds[kind].normals.push(...n0, ...n1, ...n1, ...n0, ...n1, ...n0)
  }

  triangle(a: Point, b: Point, c: Point): void {
    this.kinds.top.places.push(...a, ...b, ...c)
    this.kinds.top.normals.push(0, 0, 1, 0, 0, 1, 0, 0, 1)
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry()
    const all = KINDS.map((kind) => this.kinds[kind])
    geometry.setAttribute('position', new Float32BufferAttribute(all.flatMap(({ places }) => places), 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(all.flatMap(({ normals }) => normals), 3))
    let first = 0
    all.forEach(({ places }, i) => {
      if (places.length > 0) geometry.addGroup(first, places.length / 3, i)
      first += places.length / 3
    })
    return geometry
  }
}

/** A round post. */
function post(to: Triangles, x: number, y: number, r: number, z0: number, z1: number): void {
  const pieces = Math.max(12, Math.min(48, Math.ceil(r * 2.2)))
  const at = (i: number): Point => [Math.cos((i / pieces) * 2 * Math.PI), Math.sin((i / pieces) * 2 * Math.PI), 0]
  for (let i = 0; i < pieces; i++) {
    const [a, b] = [at(i), at(i + 1)]
    const [ax, ay, bx, by] = [x + a[0] * r, y + a[1] * r, x + b[0] * r, y + b[1] * r]
    to.quad('side', [[ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1]], a, b)
    to.triangle([x, y, z1], [ax, ay, z1], [bx, by, z1])
  }
}

/** The straight piece between two posts. */
function between(to: Triangles, [x0, y0]: readonly number[], [x1, y1]: readonly number[], r0: number, r1: number, z0: number, z1: number): void {
  const length = Math.hypot(x1! - x0!, y1! - y0!)
  if (length === 0) return
  const [nx, ny] = [-(y1! - y0!) / length, (x1! - x0!) / length]
  const corner = (x: number, y: number, r: number, z: number): Point => [x + nx * r, y + ny * r, z]
  const [a0, a1, b0, b1] = [corner(x0!, y0!, r0, z0), corner(x1!, y1!, r1, z0), corner(x0!, y0!, -r0, z0), corner(x1!, y1!, -r1, z0)]
  const up = ([x, y]: Point): Point => [x, y, z1]
  to.quad('side', [a1, a0, up(a0), up(a1)], [nx, ny, 0])
  to.quad('side', [b0, b1, up(b1), up(b0)], [-nx, -ny, 0])
  to.quad('top', [up(b0), up(b1), up(a1), up(a0)], [0, 0, 1])
}

function arc(to: Triangles, { at, radius, start, sweep, thick, bottom: from = 0, top: height }: Extract<Shape, { is: 'arc' }>): void {
  const r = thick / 2
  const pieces = Math.ceil((sweep / 360) * Math.max(48, radius * 0.8))
  const direction = (i: number): Point => {
    const angle = ((start + (sweep * i) / pieces) * Math.PI) / 180
    return [Math.cos(angle), Math.sin(angle), 0]
  }
  const on = ([x, y]: Point, distance: number, z: number): Point => [at[0] + x * distance, at[1] + y * distance, z]
  const back = ([x, y]: Point): Point => [-x, -y, 0]
  for (let i = 0; i < pieces; i++) {
    const [a, b] = [direction(i), direction(i + 1)]
    const [out, inner] = [radius + r, radius - r]
    to.quad('side', [on(a, out, from), on(b, out, from), on(b, out, height), on(a, out, height)], a, b)
    to.quad('side', [on(b, inner, from), on(a, inner, from), on(a, inner, height), on(b, inner, height)], back(b), back(a))
    to.quad('top', [on(a, inner, height), on(a, out, height), on(b, out, height), on(b, inner, height)], [0, 0, 1])
  }
  if (sweep === 360) return
  for (const i of [0, pieces]) {
    const [x, y] = on(direction(i), radius, 0)
    post(to, x, y, r, from, height)
  }
}

/** Half of the thickness with which the side walls of a road are drawn. For the engine, they have none. */
const EDGE = 1.3

/** A road along a path, with its side walls. */
function road(to: Triangles, { path, width, side }: Extract<Shape, { is: 'road' }>): void {
  if (!path) throw new Error('No table of the homepage has a road in pieces, so nothing draws it. Fix: use a path, or draw it from lineOf().')
  // At each point: the way to the left, and the middle of the road.
  const points = path.map((point, i) => {
    const [before, after] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!]
    const length = Math.hypot(after[0] - before[0], after[1] - before[1])
    return { point, left: [-(after[1] - before[1]) / length, (after[0] - before[0]) / length] as const }
  })
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!]
    const on = ({ point: [x, y, z], left }: typeof a, across: number, up: number): Point => [x + left[0] * across, y + left[1] * across, z + up]
    const half = width / 2
    to.quad('bed', [on(a, -half, 0), on(b, -half, 0), on(b, half, 0), on(a, half, 0)], [0, 0, 1])
    if (side === 0) continue
    for (const sign of [1, -1] as const) {
      const [near, far] = [half * sign, half * sign + 2 * EDGE * sign]
      const [right, left] = sign === 1 ? [near, far] : [far, near]
      const normal: Point = [(a.left[0] + b.left[0]) / 2, (a.left[1] + b.left[1]) / 2, 0]
      to.quad('top', [on(a, right, side), on(b, right, side), on(b, left, side), on(a, left, side)], [0, 0, 1])
      to.quad('side', [on(b, left, 0), on(a, left, 0), on(a, left, side), on(b, left, side)], normal)
      to.quad('side', [on(a, right, 0), on(b, right, 0), on(b, right, side), on(a, right, side)], [-normal[0], -normal[1], 0])
    }
  }
}

/** The geometry of all shapes of a solid, in mm. A wall that is too thin to see is drawn `least` mm thick to each side. */
export function geometryOf(shapes: readonly Shape[], least = 0): BufferGeometry {
  const triangles = new Triangles()
  for (const shape of shapes) {
    if (shape.is === 'arc') arc(triangles, shape)
    else if (shape.is === 'road') road(triangles, shape)
    else if (shape.is === 'wall') {
      const { path, thick, thickEnd = thick, bottom = 0, top } = shape
      const half = path.map((_, i) => Math.max(least, (i > 0 && i === path.length - 1 ? thickEnd : thick) / 2))
      path.forEach((point, i) => {
        post(triangles, point[0], point[1], half[i]!, bottom, top)
        if (i > 0) between(triangles, path[i - 1]!, point, half[i - 1]!, half[i]!, bottom, top)
      })
    }
  }
  return triangles.build()
}

/** The colors of what lies on top, of what stands upright, and of the floor of a road. */
export type Paints = readonly [top: Material, side: Material, bed?: Material]

/** A solid at its place. One that turns stands in a group of its own, whose rotation is its angle. */
export function meshOf(solid: Pick<Solid, 'shapes' | 'motion'>, paints: Paints, least = 0): Group {
  const { motion, shapes } = solid
  const geometry = geometryOf(shapes, least)
  const mesh = new Mesh(geometry, paints.filter((one) => one !== undefined))
  mesh.castShadow = true
  const group = new Group()
  if (motion?.is === 'hinge' || motion?.is === 'turn') {
    geometry.translate(-motion.at[0], -motion.at[1], 0)
    group.position.set(motion.at[0], motion.at[1], 0)
  }
  group.add(mesh)
  return group
}

/** Gives the memory of a picture back that is not needed any more. The colors belong to the stage. */
export function forget(group: Group): void {
  group.removeFromParent()
  group.traverse((one) => {
    if (one instanceof Mesh) one.geometry.dispose()
  })
}

/** A ball of the size 1 with a stripe, so that one sees how it turns. */
export function ballMesh(ball: Material, stripe: Material): Group {
  const group = new Group()
  const [half, turn] = [0.17, Math.PI * 2]
  for (const [from, size, material] of [
    [0, Math.PI / 2 - half, ball],
    [Math.PI / 2 - half, 2 * half, stripe],
    [Math.PI / 2 + half, Math.PI / 2 - half, ball],
  ] as const) {
    const mesh = new Mesh(new SphereGeometry(1, 48, 16, 0, turn, from, size), material)
    mesh.castShadow = true
    // So one sees the stripe from above.
    mesh.rotation.x = 0.9
    group.add(mesh)
  }
  return group
}
