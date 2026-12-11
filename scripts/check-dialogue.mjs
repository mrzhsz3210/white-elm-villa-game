import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { checkComplete, decodePackFile, events } from '../src/terminal/dialogue.ts'

const [directory, ...flags] = process.argv.slice(2)
if (!directory || flags.some(flag => flag !== '--complete')) {
  console.error('用法：npm run dialogue:check -- <包目录> [--complete]')
  process.exit(2)
}
const files = (await readdir(directory)).filter(file => file.endsWith('.json')).sort()
if (!files.length) throw new Error('所选目录没有 JSON 角色包。')
const packs = {}
let invalid = false
for (const file of files) {
  try {
    const path = join(directory, file)
    if ((await stat(path)).size > 16 * 1024 * 1024) throw new Error('角色包超过 16 MB。')
    const source = JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''))
    const imported = decodePackFile(source)
    if (flags.includes('--complete') && (Array.isArray(source) ? source : [source]).some(pack => pack.version !== 2)) {
      throw new Error('完整交稿需要 v2 动作与对白。')
    }
    const duplicate = imported.find(pack => packs[pack.role])
    if (duplicate) throw new Error('角色重复：' + duplicate.role)
    for (const pack of imported) {
      packs[pack.role] = pack
      const count = [...Object.values(pack.events), ...Object.values(pack.milestones)].flat().length
      console.log(file + ' · ' + pack.role + ' · ' + count + ' 套')
    }
  } catch (error) {
    invalid = true
    console.error(file + ' · ' + error.message)
  }
}
const missing = flags.includes('--complete') ? checkComplete(packs) : []
if (missing.length) console.error(missing.join('\n'))
if (invalid || missing.length) process.exitCode = 1
else console.log(events.length + ' 个写作点 · ' + (flags.includes('--complete') ? '完整包' : '局部包') + '校验通过')
