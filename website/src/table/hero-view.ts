// The picture of the first screen: its solids, the ball, and the letters that sink into the page.
import { Group, Mesh, PlaneGeometry, type Material } from 'three'
import type { Sensor, Solid } from 'pinertia'
import { Play } from 'pinertia/play'
import { Hero, type HeroLayout } from './hero.ts'
import { sayHit } from './live.ts'
import { LETTERS, type Letter } from './logo.ts'
import { ballMesh, meshOf } from './mesh.ts'
import type { Stage } from './stage.ts'

/** How fast a letter sinks and rises, as a share of the way in a second. */
const SINKS = 9

export class HeroView {
  readonly hero: Hero
  readonly group = new Group()
  private readonly parts = new Map<string, Group>()
  private readonly heights = new Map<string, number>()
  private readonly ball: Group
  readonly play: Play
  /** How high something still jumps after a kick, down to 0. */
  private readonly kicks = new Map<string, number>()

  /** `onLetters` hears it when other letters are down. The game of `old` goes on. */
  constructor(stage: Stage, layout: HeroLayout, onLetters: () => void, old?: HeroView) {
    this.hero = new Hero(layout, {
      onLetters: () => {
        // The whole table jumps when all letters are down.
        if (this.hero.down.size === LETTERS.length) for (const id of this.parts.keys()) this.kicks.set(id, 2)
        onLetters()
      },
      onHit: sayHit,
      onKick: (id) => this.kicks.set(id, 1),
    })
    if (old) this.hero.follow(old.hero)
    this.play = new Play(this.hero.world)
    const { paints } = stage
    const paintsOf = ({ id, tag }: Solid | Sensor) => (tag === 'letter' ? paints.ink : id === 'rails' ? paints.rail : paints.coral)
    for (const solid of this.hero.world.solids) {
      if (solid.id === 'floor' || solid.id === 'fence') continue
      const group = meshOf(solid, paintsOf(solid))
      this.parts.set(solid.id, group)
      this.heights.set(solid.id, this.hero.down.has(solid.id as Letter) ? 0 : 1)
      this.group.add(group)
    }
    this.ball = ballMesh(stage.ball, stage.stripe)
    this.group.add(this.ball, plate(layout, stage.mask))
  }

  go(seconds: number): void {
    this.play.go(seconds, (step) => this.hero.step(step))
  }

  show(seconds: number): void {
    const { hero, parts, ball, play } = this
    for (const [id, group] of parts) {
      const [mesh] = group.children as [Mesh]
      if (id === 'left' || id === 'right') group.rotation.z = (play.moved(id) * Math.PI) / 180
      const kick = this.kicks.get(id) ?? 0
      if (kick > 0) {
        this.kicks.set(id, Math.max(0, kick - seconds * 6))
        mesh.scale.set(1, 1, 1 + kick * 0.35)
      }
      if (!LETTERS.includes(id as Letter)) continue
      const goal = hero.down.has(id as Letter) ? 0 : 1
      const now = this.heights.get(id)!
      const next = goal > now ? Math.min(goal, now + SINKS * seconds) : Math.max(goal, now - SINKS * seconds)
      this.heights.set(id, next)
      group.visible = next > 0
      group.scale.z = Math.max(next, 0.001)
    }
    const [one] = hero.world.balls
    ball.visible = Boolean(one)
    if (!one) return
    const { at, turned } = play.ball(one.id)!
    ball.position.set(...at)
    ball.quaternion.set(...turned)
    ball.scale.setScalar(one.radius)
  }

  /** Something still moves in the picture. */
  get isMoving(): boolean {
    return !this.hero.isAsleep || [...this.kicks.values()].some((kick) => kick > 0)
  }
}

/** The plate below the flippers. It looks like the page, because it has no color, but it hides the ball under it, and the shadow of its own front. */
function plate({ edge, end, radius }: HeroLayout, mask: Material): Mesh {
  const high = 4 * radius
  const mesh = new Mesh(new PlaneGeometry(2 * end + 80, high), mask)
  mesh.position.set(0, edge - high / 2, 2 * radius + 2)
  mesh.renderOrder = -1
  return mesh
}
