// bun test/check.ts <adventure id>...: the format check, for whoever is writing one.
import { checkAdventure, measure } from '../src/game/check'

let failed = false
for (const id of process.argv.slice(2)) {
  const a = (await import(`../src/adventures/${id}.ts`)).default
  const bad = checkAdventure(a)
  console.log(`${id}: ${measure(a)}`)
  for (const b of bad) console.log(`  ${b}`)
  failed ||= bad.length > 0
}
process.exit(failed ? 1 : 0)
