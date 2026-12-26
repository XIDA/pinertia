// Gives crowds to all worlds whose options do not name them: node --import ./test/crowds-on.ts --test <files>.
import { registerHooks } from 'node:module'

const ASKS = 'const { maxBalls = Infinity, gravity, crowds, ...others } = options'

// It imports nothing of `src` itself: a test that changes the engine while it loads would come too late.
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context)
    if (!url.endsWith('/src/world/running-world.ts')) return loaded
    const source = String(loaded.source)
    if (!source.includes(ASKS)) throw new Error('Fix: change this text as you changed it in running-world.ts.')
    const own = "\nimport { crowds as allCrowds } from '../crowds.ts'\n"
    return {
      ...loaded,
      source:
        source.replace(
          ASKS,
          `${ASKS.replace('crowds,', 'crowds: own,')}\n    const crowds = 'crowds' in options ? own : allCrowds`,
        ) + own,
    }
  },
})
