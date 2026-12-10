import { readFile } from 'node:fs/promises'
import { BRANCH_ACTIONS, decodeStory } from '../src/story.ts'

const story = decodeStory(JSON.parse(await readFile(new URL('../public/story/white-elm-story.json', import.meta.url), 'utf8')))
const unsupported = Object.entries(story.entries).flatMap(([id, entry]) =>
  Object.values(entry.choices ?? {}).filter(choice => !BRANCH_ACTIONS.has(choice.action_id)).map(choice => `${id} / ${choice.action_id}`),
)
if (story.status === 'ready' && unsupported.length) {
  throw new Error(`剧情分支引用了客户端尚无对应操作的动作。\n${unsupported.join('\n')}`)
}
console.log(`剧情 Schema v1 · ${story.status} · ${Object.keys(story.entries).length} 条目`)
