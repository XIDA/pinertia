// Runs inside of `npm version`: npm has just written the new number into package.json and package-lock.json, and this writes it into the engine.
import { readFileSync, writeFileSync } from 'node:fs'

const FILE = 'src/base/version.ts'
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
writeFileSync(FILE, readFileSync(FILE, 'utf8').replace(/version = '[^']*'/, `version = '${version}'`))
