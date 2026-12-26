// Lets Node find the engine by its name, as the bundler does: it is the source of this repository. For the tests, and for the build of the pages.
import { registerHooks } from 'node:module'
const source = (name) => new URL(`../../src/${name}.ts`, import.meta.url).href
const ENGINE = { pinertia: source('index'), 'pinertia/play': source('play'), 'pinertia/debug': source('debug'), 'pinertia/crowds': source('crowds'), 'pinertia/testing': source('testing') }
registerHooks({ resolve: (name, context, next) => (ENGINE[name] ? { url: ENGINE[name], shortCircuit: true } : next(name, context)) })
