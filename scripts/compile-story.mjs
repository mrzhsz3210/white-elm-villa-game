import { readFile, writeFile } from 'node:fs/promises'
import Ajv2020 from 'ajv/dist/2020.js'
import standalone from 'ajv/dist/standalone/index.js'

const schema = JSON.parse(await readFile(new URL('../public/story/white-elm-story.schema.json', import.meta.url), 'utf8'))
const ajv = new Ajv2020({ allErrors: true, strictTypes: false, code: { source: true, esm: true } })
const imports = new Map()
const validator = standalone(ajv, ajv.compile(schema)).replace(
  /require\(("([^"]+)"|'([^']+)')\)/g,
  (_, quoted, doubleQuoted, singleQuoted) => {
    const path = doubleQuoted || singleQuoted
    if (!imports.has(path)) imports.set(path, `runtime${imports.size}`)
    return imports.get(path)
  },
)
const dependencies = [...imports].map(([path, variable]) => `import ${variable} from ${JSON.stringify(path.endsWith('.js') ? path : path + '.js')};`)
await writeFile(new URL('../src/story-validator.mjs', import.meta.url), [...dependencies, validator].join('\n'))
