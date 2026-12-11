import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { decodeStory, indexStory, matchStory, storyText } from '../src/story.ts'
import type { EndingId, GameEvent } from '../src/game/model.ts'

const payload = decodeStory(JSON.parse(readFileSync(new URL('../public/story/white-elm-story.json', import.meta.url), 'utf8')))
const index = indexStory(payload)

function event(id: string, facts: GameEvent['facts'] = {}, turn = 0): GameEvent {
  return { id, facts, turn, text: '', visibility: 'player' }
}

test('the bundled numbered openings play their exact immersion and concise text', () => {
  const triggers = [
    ['opening.lobby', event('game.lobby_opened')],
    ['opening.bedroom', event('game.started', { room_id: 'own' })],
    ['opening.entryway', event('game.started', { room_id: 'hall' })],
  ] as const
  for (const [id, opening] of triggers) {
    const [match] = matchStory(index, opening, 'player')
    assert.equal(match.id, id)
    const accepted = Object.entries(payload.entries[id].variants)
      .filter(([key]) => key === 'immersive_v01' || /^v\d+$/.test(key)).map(([, text]) => text)
    assert.ok(accepted.includes(storyText(match, 'immersive').body))
    assert.equal(storyText(match, 'concise').body, payload.entries[id].variants.concise_v01)
  }
})

test('new movement passages require their matching narrative scene', () => {
  const moved = event('player.moved', { room_id: 'west', floor: '1F' }, 7)
  assert.deepEqual(matchStory(index, moved, 'player'), [])
  moved.facts.narrative_scene = 'cross.fennel.east.player.west'
  const matches = matchStory(index, moved, 'player')
  assert.deepEqual(matches.map(match => match.id), ['scene.cross.fennel.east.player.west'])
  assert.ok(Object.values(matches[0].entry.variants).includes(storyText(matches[0], 'immersive').body))
})

test('hunter sighting and collectible text respects the actor and item kind', () => {
  const [seen] = matchStory(index, event('hunter.seen', { hunter_id: 'tonka' }, 7), 'player')
  assert.equal(storyText(seen, 'immersive').body, seen.entry.variants.immersive_v03)
  for (const [kind, key] of [['heels', 'concise_v01'], ['socks', 'concise_v02']] as const) {
    const [found] = matchStory(index, event('collectible.found', { item_kind: kind }, 7), 'player')
    assert.equal(storyText(found, 'concise').body, found.entry.variants[key])
    const valid = kind === 'heels' ? ['immersive_v01', 'immersive_v04'] : ['immersive_v02', 'immersive_v05']
    assert.ok(valid.some(variant => found.entry.variants[variant] === storyText(found, 'immersive').body))
  }
})

test('missing concise copy falls back verbatim and selection stays stable across fact key order', () => {
  const [watch] = matchStory(index, event('myrrh.watch.started', { hunter_id: 'myrrh', spot_id: 'wardrobe' }, 2), 'player')
  const actual = storyText(watch, 'immersive').body
  const valid = Object.values(watch.entry.variants)
  assert.ok(valid.includes(actual))
  assert.equal(storyText(watch, 'concise').body, actual)
  const [restore] = matchStory(index, event('myrrh.watch.started', { spot_id: 'wardrobe', hunter_id: 'myrrh' }, 2), 'player')
  assert.equal(storyText(restore, 'immersive').body, actual)
  const [crate] = matchStory(index, event('myrrh.watch.started', { spot_id: '没1' }, 2), 'player')
  assert.equal(storyText(crate, 'immersive').body, crate.entry.variants.immersive_v09)
  const [dawn] = matchStory(index, event('game.ended', { ending_id: 'dawn', room_id: 'study' }, 20), 'player', 'dawn')
  assert.ok(dawn.entry.variants.immersive_v01.length > 150)
  assert.equal(storyText(dawn, 'concise').body, dawn.entry.variants.immersive_v01)
})

test('recovering from aura does not narrate onset, and every authored ending has an exact display', () => {
  assert.deepEqual(matchStory(index, event('fennel.aura.sampled', { aura: 0, covered: false }), 'player'), [])
  const endings = Object.entries(payload.entries).filter(([, entry]) => entry.kind === 'ending')
  assert.ok(endings.length > 0)
  for (const [id, entry] of endings) {
    const ending = entry.ending_id as EndingId
    const matches = matchStory(index, event('game.ended', { ending_id: ending, room_id: 'study' }, 9), 'player', ending)
    const match = matches.find(candidate => candidate.id === id)
    assert.ok(match)
    assert.ok(matches.every(candidate => candidate.entry.ending_id === ending))
    assert.ok(Object.values(entry.variants).includes(storyText(match, 'immersive').body))
  }
})
