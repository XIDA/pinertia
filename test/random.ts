// Random numbers that are the same in each run (mulberry32 by Tommy Ettinger, public domain).

export interface Random {
  /** The next number, from 0 up to but not 1. */
  next(): number
  /** Save it, and give it to `seeded` to go on from here. */
  readonly state: number
}

export function seeded(seed: number): Random {
  if (!Number.isInteger(seed)) throw new Error(`A seed must be a whole number, not ${seed}.\nFix: use a number such as 1.`)
  let state = seed | 0
  return {
    next() {
      state = (state + 0x6d2b79f5) | 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    },
    get state() {
      return state
    },
  }
}
