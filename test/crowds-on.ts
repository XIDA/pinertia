// Switches crowds on for all worlds: node --import ./test/crowds-on.ts --test <files>. See src/solver/crowd.ts.
import { registerHooks } from 'node:module'

// It imports nothing of `src` itself: a test that changes the engine while it loads would come too late.
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context)
    if (!url.endsWith('/src/solver/step.ts')) return loaded
    const own =
      "\nimport { Crowds } from './crowd.ts'\nimport { crowdsIn } from './world.ts'\ncrowdsIn.make = () => new Crowds()\n"
    return { ...loaded, source: String(loaded.source) + own }
  },
})
