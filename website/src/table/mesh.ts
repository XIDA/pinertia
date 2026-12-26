// Makes the picture of a solid from the same shapes that the engine uses, so what one sees is what a ball hits.
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, SphereGeometry, type Material } from 'three'
import { lineOf, type Road, type Shape, type Solid, type XYZ } from 'pinertia'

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

/** A road with its side walls. One that also bends up is seen from its side, so its floor gets an edge there, as thick as the walls. */
function road(to: Triangles, shape: Road): void {
  const { side } = shape
  const points = lineOf(shape)
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!]
    /** A place so far beside the edge of the road, 1 for the left one and -1 for the right one, and so high above its floor. */
    const on = ({ at, left, up, width }: typeof a, sign: number, beside: number, high: number): Point => {
      const across = sign * (width / 2 + beside)
      return [at[0] + left[0] * across + up[0] * high, at[1] + left[1] * across + up[1] * high, at[2] + left[2] * across + up[2] * high]
    }
    to.quad('bed', [on(a, -1, 0, 0), on(b, -1, 0, 0), on(b, 1, 0, 0), on(a, 1, 0, 0)], a.up, b.up)
    if (side === 0) continue
    for (const sign of [1, -1] as const) {
      // Turned the other way around on the right side, so that each surface shows its front.
      const quad = (kind: Kind, corners: readonly [Point, Point, Point, Point], n0: Point, n1: Point): void => {
        const [p, q, r, s] = corners
        to.quad(kind, sign === 1 ? corners : [q, p, s, r], sign === 1 ? n0 : n1, sign === 1 ? n1 : n0)
      }
      const beside = ([x, y, z]: Point, by: number): Point => [x * by, y * by, z * by]
      const [out0, out1] = [beside(a.left, sign), beside(b.left, sign)]
      const thick = 2 * EDGE
      quad('top', [on(a, sign, 0, side), on(b, sign, 0, side), on(b, sign, thick, side), on(a, sign, thick, side)], a.up, b.up)
      quad('side', [on(b, sign, thick, 0), on(a, sign, thick, 0), on(a, sign, thick, side), on(b, sign, thick, side)], out1, out0)
      quad('side', [on(a, sign, 0, 0), on(b, sign, 0, 0), on(b, sign, 0, side), on(a, sign, 0, side)], beside(a.left, -sign), beside(b.left, -sign))
      if (shape.pieces) quad('top', [on(b, sign, thick, -thick), on(a, sign, thick, -thick), on(a, sign, thick, 0), on(b, sign, thick, 0)], out1, out0)
    }
  }
}

/** A flat band along a way, seen from the front: from smaller y. */
export function bandOf(way: readonly XYZ[], wide: number, paint: Material): Mesh {
  const triangles = new Triangles()
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1]!, way[i]!]
    const [x, z] = [b[0] - a[0], b[2] - a[2]]
    const long = Math.hypot(x, z)
    if (long === 0) continue
    // Each piece goes on for a hair, so that no gap opens in a bend.
    const [ex, ez] = [(x / long) * wide * 0.25, (z / long) * wide * 0.25]
    const [nx, nz] = [(-z / long) * wide * 0.5, (x / long) * wide * 0.5]
    triangles.quad('top', [[a[0] - ex - nx, a[1], a[2] - ez - nz], [b[0] + ex - nx, b[1], b[2] + ez - nz], [b[0] + ex + nx, b[1], b[2] + ez + nz], [a[0] - ex + nx, a[1], a[2] - ez + nz]], [0, -1, 0])
  }
  return new Mesh(triangles.build(), [paint])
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

/** A ball of the size 1 with a stripe, so that one sees how it turns. The stripe leans, so one sees it from above, too. A ball that turns only as a clock does has a hand instead, from its middle to its right edge: a bar through all of it would be the sign for "no entry". */
export function ballMesh(ball: Material, stripe: Material, isClock = false): Group {
  const group = new Group()
  const [half, turn] = [0.17, Math.PI * 2]
  const ring = [Math.PI / 2 - half, 2 * half] as const
  for (const [from, size, material, start, long] of [
    [0, Math.PI / 2 - half, ball, 0, turn],
    [Math.PI / 2 + half, Math.PI / 2 - half, ball, 0, turn],
    ...(isClock ? [[...ring, stripe, turn / 4, turn / 2], [...ring, ball, (3 * turn) / 4, turn / 2]] as const : [[...ring, stripe, 0, turn]] as const),
  ] as const) {
    const mesh = new Mesh(new SphereGeometry(1, 48, 16, start, long, from, size), material)
    mesh.castShadow = true
    mesh.rotation.x = isClock ? 0 : 0.9
    group.add(mesh)
  }
  return group
}
