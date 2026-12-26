// A flat grid, seen from above, that lists the fixed parts near every place.
// Carried parts are not in it: there are few of them, and they move.

import { FAR } from './constants.ts'
import { empty } from './math.ts'
import type { Ball, SolverWorld } from './world.ts'

const SMALLEST_CELL = 0.03
const MOST_CELLS_ACROSS = 200
/** The list of a ball covers this much more room than it needs now, in ball radii. So a new search is rare. */
const SPARE_ROOM = 0.7

export function buildGrid(world: SolverWorld): void {
  const inGrid: number[] = []
  world.partsOf = []
  let minX = FAR
  let minY = FAR
  let maxX = -FAR
  let maxY = -FAR
  world.parts.forEach((part, id) => {
    if (part.owner >= 0) (world.partsOf[part.owner] ??= []).push(part)
    if (part.mover >= 0) return
    inGrid.push(id)
    minX = Math.min(minX, part.minX)
    minY = Math.min(minY, part.minY)
    maxX = Math.max(maxX, part.maxX)
    maxY = Math.max(maxY, part.maxY)
  })
  if (maxX < minX) {
    minX = minY = 0
    maxX = maxY = 1
  }
  world.cellSize = Math.max(SMALLEST_CELL, Math.max(maxX - minX, maxY - minY) / MOST_CELLS_ACROSS)
  world.gridX = minX
  world.gridY = minY
  world.gridWidth = Math.floor((maxX - minX) / world.cellSize) + 1
  world.gridHeight = Math.floor((maxY - minY) / world.cellSize) + 1
  world.grid = []
  for (let i = 0; i < world.gridWidth * world.gridHeight; i++) world.grid.push([])
  for (const id of inGrid) {
    const part = world.parts[id]!
    const x1 = cellOf(part.maxX, minX, world.cellSize)
    const y1 = cellOf(part.maxY, minY, world.cellSize)
    for (let y = cellOf(part.minY, minY, world.cellSize); y <= y1; y++) {
      for (let x = cellOf(part.minX, minX, world.cellSize); x <= x1; x++) world.grid[y * world.gridWidth + x]!.push(id)
    }
  }
  for (const ball of world.balls) ball.nearMaxX = -FAR
  world.gridReady = true
}

function cellOf(place: number, start: number, cellSize: number): number {
  return Math.floor((place - start) / cellSize)
}

/** Makes sure that ball.near lists every fixed part in this box. */
export function findNearParts(world: SolverWorld, ball: Ball, minX: number, minY: number, maxX: number, maxY: number): void {
  if (minX >= ball.nearMinX && minY >= ball.nearMinY && maxX <= ball.nearMaxX && maxY <= ball.nearMaxY) return
  const spare = ball.radius * SPARE_ROOM
  ball.nearMinX = minX - spare
  ball.nearMinY = minY - spare
  ball.nearMaxX = maxX + spare
  ball.nearMaxY = maxY + spare
  ball.boxesSeen = -1
  listNearParts(world, ball)
}

export function findPartsAround(world: SolverWorld, ball: Ball, reach: number): void {
  findNearParts(world, ball, ball.x - reach, ball.y - reach, ball.x + reach, ball.y + reach)
}

/**
 * The order of the list decides which of two contacts at the same time comes first. It is the order of the parts, so neither the cells of the grid
 * nor the way of the ball changes a game.
 */
export function putInOrder(near: number[], id: number): void {
  let place = near.length
  // Each cell has its parts in this order already, so almost nothing moves here.
  for (; place > 0 && near[place - 1]! > id; place--) near[place] = near[place - 1]!
  near[place] = id
}

/** What a list holds depends on where the ball was when it was made. So a loaded game must list again in the same way. */
export function listAgain(world: SolverWorld): void {
  for (const ball of world.balls) if (ball.nearMaxX >= ball.nearMinX) listNearParts(world, ball)
}

function listNearParts(world: SolverWorld, ball: Ball): void {
  empty(ball.near)
  world.searchNumber++
  const x0 = Math.max(0, cellOf(ball.nearMinX, world.gridX, world.cellSize))
  const x1 = Math.min(world.gridWidth - 1, cellOf(ball.nearMaxX, world.gridX, world.cellSize))
  const y0 = Math.max(0, cellOf(ball.nearMinY, world.gridY, world.cellSize))
  const y1 = Math.min(world.gridHeight - 1, cellOf(ball.nearMaxY, world.gridY, world.cellSize))
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      for (const id of world.grid[y * world.gridWidth + x]!) {
        const part = world.parts[id]!
        if (part.lastSearch === world.searchNumber) continue
        part.lastSearch = world.searchNumber
        const apart =
          part.minX > ball.nearMaxX || part.maxX < ball.nearMinX || part.minY > ball.nearMaxY || part.maxY < ball.nearMinY
        // The fence of another shape. A table full of shapes has very many of them.
        const isForeign = part.role === 'fence' && ball.outline?.owner !== part.owner
        if (!apart && !isForeign) putInOrder(ball.near, id)
      }
    }
  }
}
