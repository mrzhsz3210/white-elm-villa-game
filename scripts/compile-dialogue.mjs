import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import Ajv from 'ajv'
import standalone from 'ajv/dist/standalone/index.js'

const root = new URL('../public/terminal-dialogue/', import.meta.url)
const read = async name => JSON.parse(await readFile(new URL(name, root), 'utf8'))
const [catalog, schema] = await Promise.all([read('events.json'), read('character-pack.schema.json')])

const keys = catalog.events.map(event => event.key)
const codes = catalog.events.map(event => event.code)
assert.equal(keys.length, 43)
assert.equal(new Set(keys).size, keys.length)
assert.equal(new Set(codes).size, codes.length)
const equalKeys = (actual, expected) => assert.deepEqual([...actual].sort(), [...expected].sort())
equalKeys(schema.properties.role.enum, catalog.roles)
equalKeys(schema.definitions.reaction.properties.role.enum, catalog.roles)
for (const branch of ['then', 'else']) {
  const dictionaries = schema.allOf[0][branch].properties
  equalKeys(dictionaries.events.propertyNames.enum, keys.filter(key => !key.startsWith('milestones.')))
  equalKeys(dictionaries.milestones.propertyNames.enum, keys.filter(key => key.startsWith('milestones.')).map(key => key.split('.')[1]))
}
for (const event of catalog.events) {
  assert.ok(event.speakers.length && event.speakers.every(role => catalog.roles.includes(role)), event.key)
  assert.ok(event.variables.includes('address') && new Set(event.variables).size === event.variables.length, event.key)
  for (const key of event.continuations ?? []) {
    const ending = catalog.events.find(candidate => candidate.key === key)
    assert.equal(ending?.part, 'ending', key)
    equalKeys(ending.speakers, event.speakers)
  }
}

const defaults = Object.fromEntries(await Promise.all(catalog.roles.map(async role =>
  [role, await read('examples/' + role + '.json')],
)))
const ajv = new Ajv({ allErrors: true, strictTypes: false, code: { source: true, esm: true } })
const validate = ajv.compile(schema)
for (const [role, pack] of Object.entries(defaults)) {
  assert.ok(validate(pack), role + ' ' + ajv.errorsText(validate.errors))
  assert.equal(pack.role, role)
}
const dependencies = new Map()
const validator = standalone(ajv, validate).replace(/require\((['"])(.*?)\1\)/g, (_, quote, module) => {
  if (!dependencies.has(module)) dependencies.set(module, 'runtime' + dependencies.size)
  return dependencies.get(module)
})
const imports = [...dependencies].map(([module, binding]) =>
  'import ' + binding + ' from ' + JSON.stringify(module.endsWith('.js') ? module : module + '.js') + ';')
await writeFile(new URL('../src/terminal/dialogue-data.mjs', import.meta.url), [
  ...imports, validator,
  'export const catalog = ' + JSON.stringify(catalog) + ';',
  'export const defaults = ' + JSON.stringify(defaults) + ';',
].join('\n'))
