import assert from 'node:assert/strict'
import test from 'node:test'
import {
  COLLECTIBLE_IDS, CRATES, CRATE_IDS, HUNTERS, OUTSIDE, ROOM_IDS, ROOMS, SECRET, WC_DOOR, WINDOW_IDS,
  WINDOWS, edgeTo, windowTo,
} from '../src/game/world.ts'
import { collected, createGame, random, type Action, type GameState } from '../src/game/model.ts'
import { cloneGame, loseSanity, turnContext } from '../src/game/mechanics.ts'
import { hunt } from '../src/game/hunters.ts'
import { act, previewPlan } from '../src/game/player.ts'
import { exits, quickActions, WAIT } from '../src/game/options.ts'
import { runTurn, surrender } from '../src/game/turn.ts'
import { exportSnapshot, importSnapshot } from '../src/game/saves.ts'
import { decodeStory, indexStory, matchStory, storyText, type Story } from '../src/story.ts'

const turn = (s: GameState, actions: Action[] = WAIT.actions) => {
  const r = runTurn(s, actions)
  assert.ok(r.ok, r.ok ? '' : r.message)
  return r.state
}
const newGame = () => createGame('dawn', 'bedroom', 11143, 'test')

test('nineteen room states, eleven two-way windows, and the non-room front door', () => {
  assert.equal(ROOM_IDS.length, 19)
  assert.equal(WINDOW_IDS.length, 11)
  for (const id of WINDOW_IDS) {
    const { a, b } = WINDOWS[id]
    assert.equal(windowTo(id, a), b)
    assert.equal(windowTo(id, b), a)
  }
  assert.equal(windowTo('W_S1', '1F_厨房'), null)
  assert.equal(ROOM_IDS.includes(OUTSIDE as typeof ROOM_IDS[number]), false)
  assert.ok(edgeTo('1F_餐厅', '1F_厨房'))
})

test('the same seed assigns one shoe to every owner, with the three independent crate effects', () => {
  const a = newGame()
  assert.deepEqual(a, newGame())
  assert.equal(CRATE_IDS.length, 9)
  for (const id of HUNTERS) {
    const boxes = CRATE_IDS.filter(key => CRATES[key].owner === id)
    assert.deepEqual(boxes.map(key => a.crates[key].content.kind).sort(), ['item', 'shock', 'shoe'])
  }
})

test('invalid queues are atomic, while door then move is an ordered, single-turn operation', () => {
  const s = newGame()
  const door = edgeTo(s.room, '2F_走廊')!
  const before = cloneGame(s)
  assert.equal(runTurn(s, [{ type: 'move', room: '2F_走廊' }, { type: 'door', edge: door.id }]).ok, false)
  assert.equal(runTurn(s, [{ type: 'window', id: 'W_S1' }, { type: 'move', room: '1F_西走廊' }]).ok, false)
  assert.deepEqual(s, before)
  const valid: Action[] = [{ type: 'door', edge: door.id }, { type: 'move', room: '2F_走廊' }]
  assert.ok(previewPlan(s, valid).ok)
  assert.equal(turn(s, valid).completed, 1)
})

test('hidden doors remain invisible in movement options until investigated', () => {
  const s = newGame()
  assert.equal(exits(s).some(choice => choice.actions.some(a => a.type === 'door' && a.edge === SECRET)), false)
  const check = previewPlan(s, [{ type: 'wall' }])
  assert.ok(check.ok && check.preview.secret)
  assert.equal(s.secret, false)
})

test('forecasts do not leak a remote door that hunters opened out of sight', () => {
  const s = createGame('dawn', 'entryway', 713, 'forecast')
  const remote = edgeTo('1F_东走廊', '1F_厨房')!
  s.doors[remote.id].open = true
  const check = previewPlan(s, [{ type: 'move', room: '1F_东走廊' }], true)
  assert.ok(check.ok)
  assert.equal(check.preview.doors[remote.id].open, false)
  assert.equal(s.doors[remote.id].open, true)
})

test('first miss guarantees the collectible on the second search without running another roll', () => {
  const s = newGame()
  s.room = '2F_没药卧室'
  while (random(cloneGame(s)) < .6) random(s)
  const search: Action = { type: 'search_socks', id: 'C_没药袜' }
  const ctx = turnContext()
  act(s, search, ctx)
  const rng = s.rng
  assert.equal(s.loot.C_没药袜.placed, 'source')
  assert.equal(s.bag.length, 0)
  assert.equal(s.looseJunk.length, 1)
  act(s, search, ctx)
  assert.equal(s.rng, rng)
  assert.equal(s.loot.C_没药袜.placed, 'carried')
})

test('full bag pickup leaves the ground item and old bag intact until a valid replacement', () => {
  const s = newGame()
  s.room = '1F_厨房'
  s.bag = ['scarf', 'insole', 'footcream', 'heartk', 'blacksilk']
  for (const id of s.bag) s.items[id] = 'bag'
  assert.equal(runTurn(s, [{ type: 'pick_item', id: 'milktea' }]).ok, false)
  assert.equal(s.items.milktea, '1F_厨房')
  const next = turn(s, [{ type: 'pick_item', id: 'milktea', replace: 'scarf' }])
  assert.equal(next.items.scarf, 'spent')
  assert.ok(next.bag.includes('milktea'))
  assert.equal(next.bag.length, 5)
})

test('front escape ends the current turn once and leaves the hunter phase unrun', () => {
  const s = createGame('dawn', 'entryway', 22, 'escape')
  s.completed = 6
  for (const id of COLLECTIBLE_IDS) s.loot[id].placed = 'carried'
  s.worn = 'C_没药袜'
  s.loot.C_没药袜.placed = 'worn'
  const escaped = turn(s, [{ type: 'front', confirmed: true }])
  assert.equal(escaped.ending?.id, 'early_escape')
  assert.equal(escaped.ending?.completed, 7)
  assert.equal(escaped.ending?.photo, false)
  assert.equal(escaped.hunters.tonka.room, OUTSIDE)
  s.mode = 'endless'
  assert.equal(turn(s, [{ type: 'front', confirmed: true }]).ending?.id, 'exposed')
})

test('Tonka enters exactly on turn seven, and a dawn victory occurs only after living through turn twenty', () => {
  const s = newGame()
  s.room = '2F_办公室'
  s.hide = 'file_cabinet'
  s.completed = 5
  const six = turn(s)
  assert.equal(six.hunters.tonka.room, OUTSIDE)
  const seven = turn(six)
  assert.notEqual(seven.hunters.tonka.room, OUTSIDE)
  assert.equal(seven.events.filter(event => event.id === 'tonka.arrived').length, 1)
  const next = newGame()
  next.completed = 19
  next.room = 'B1_酒窖'
  next.hunters.tonka.room = '1F_客厅'
  assert.equal(turn(next).ending?.id, 'dawn')
  next.mode = 'endless'
  assert.equal(turn(next).ending, null)
})

test('the first WC push blocks every hunter for that turn, and the worn lock cannot be reset', () => {
  const s = createGame('endless', 'entryway', 11, 'lock')
  s.room = '1F_厕所'
  s.completed = 8
  for (const hunter of ['myrrh', 'fennel'] as const) {
    s.hunters[hunter].room = '1F_门厅'
    s.hunters[hunter].lead = { room: '1F_厕所', source: 'pressure', through: 20 }
  }
  const next = turn(s, [{ type: 'lock' }])
  assert.equal(next.doors[WC_DOOR].open, false)
  assert.equal(next.doors[WC_DOOR].knocked, 9)
  assert.equal(next.hunters.myrrh.room, '1F_门厅')
  assert.equal(next.hunters.fennel.room, '1F_门厅')
  assert.equal(previewPlan(next, [{ type: 'lock' }]).ok, false)
})

test('a real Fennel aura can capture a sealed player using Shadow, without a leaked sighting', () => {
  const s = newGame()
  s.room = '1F_厨房'
  s.hide = 'cabinet'
  s.aura = 2
  s.charge = 3
  s.hunters.fennel.room = s.room
  const next = turn(s, [{ type: 'stealth' }])
  assert.equal(next.ending?.reason, 'aura')
  assert.equal(next.sightings.some(sighting => sighting.hunter === 'fennel'), false)
})

test('Shadow charge is retained through a subsequent loss and is not recharged on activation', () => {
  const s = newGame()
  s.room = 'B1_酒窖'
  s.charge = 2
  s.curse = true
  assert.equal(turn(s).charge, 2)
  s.curse = false
  assert.equal(turn(s).charge, 3)
  s.charge = 3
  assert.equal(turn(s, [{ type: 'stealth' }]).charge, 0)
})

test('zero sanity rolls only on a true transition to zero', () => {
  const s = newGame()
  while (random(cloneGame(s)) < .5) random(s)
  s.sanity = 5
  const ctx = turnContext()
  loseSanity(s, ctx, 10, 'test', '一阵异香。')
  const rng = s.rng
  loseSanity(s, ctx, 10, 'test', '一阵异香。')
  assert.equal(s.rng, rng)
  assert.equal(s.events.filter(event => event.id === 'dice.zero').length, 1)
})

test('Myrrh warns once and watches the vacated spot in the private replay', () => {
  const s = newGame()
  s.room = '2F_主角卧室'
  s.hide = 'wardrobe'
  s.hunters.myrrh.room = s.room
  const watched = turn(s)
  assert.equal(watched.watch?.due, 2)
  assert.equal(watched.ending, null)
  const left = turn(watched, [{ type: 'leave' }, { type: 'window', id: 'W_S1' }])
  assert.ok(left.events.some(event => event.id === 'myrrh.watch.empty_spot_discovered' && event.visibility === 'postgame_or_author'))
  assert.equal(left.watch, null)
})

test('surrender preserves time and detects both special endings', () => {
  const a = newGame()
  assert.equal(surrender(a).ending?.id, 'instant_surrender')
  assert.equal(surrender(a).completed, 0)
  a.completed = 19
  a.room = 'B1_仓库'
  a.worn = 'C_茴香袜'
  a.loot.C_茴香袜.placed = 'worn'
  const b = surrender(a)
  assert.equal(b.ending?.id, 'mind_control')
  assert.equal(b.ending?.photo, true)
  assert.equal(b.completed, 19)
})

test('snapshot preserves deterministic continuation and rejects invalid coordinates and missing fields', () => {
  const a = turn(newGame(), [{ type: 'wall' }, { type: 'hide', spot: 'wardrobe' }])
  const b = importSnapshot(exportSnapshot(a))
  assert.deepEqual(a, b)
  assert.deepEqual(turn(b), turn(a))
  assert.throws(() => importSnapshot(exportSnapshot(a).replaceAll('2F_主角卧室','2F_虚构房间')), /位置/)
  assert.throws(() => importSnapshot('【白榆存档快照】\n{"rules_version":"v2.4.0","completed_turns":2}'), /对局 ID/)
})

test('draft Schema v1 compatibility and independent privacy on both story entries and engine events', () => {
  const input: Story = {
    $schema: './white-elm-story.schema.json', schema_version: 1, locale: 'zh-CN', status: 'draft',
    entries: {
      'scene.myrrh.watch_empty_spot': {
        kind: 'scene', trigger: { event: 'myrrh.watch.empty_spot_discovered' },
        visibility: 'postgame_or_author', variants: { immersive: '长文', concise: '短文', scent: '香气' },
      },
      'branch.start.spawn': {
        kind: 'branch', trigger: { event: 'game.spawn_selection_opened' }, visibility: 'player', variants: {},
        choices: { bedroom: { label: '卧室惊醒', action_id: 'game.choose_bedroom' } },
      },
    },
  }
  const event = {
    turn: 2, id: 'myrrh.watch.empty_spot_discovered', text: '',
    facts: { room_id: 'own' }, visibility: 'postgame_or_author' as const,
  }
  const index = indexStory(decodeStory(input))
  assert.deepEqual(matchStory(index, event, 'player'), [])
  const match = matchStory(index, event, 'truth')[0]
  assert.equal(storyText(match, 'concise').body, '短文')
  assert.equal(storyText(match, 'immersive').scent, '香气')
  input.entries['scene.myrrh.watch_empty_spot'].visibility = 'player'
  assert.deepEqual(matchStory(indexStory(decodeStory(input)), event, 'player'), [])
  input.entries['branch.start.spawn'].choices!.bedroom.next_entry_id = 'missing.entry'
  assert.throws(() => decodeStory(input), /不存在/)
})

test('quick action candidates do not consult hidden hunter coordinates', () => {
  const s = newGame()
  for (const start of ROOM_IDS) {
    s.room = start
    s.hide = null
    const before = quickActions(s)
    s.hunters.myrrh.room = start
    assert.deepEqual(quickActions(s), before)
    for (const candidate of before) assert.ok(previewPlan(s, candidate.actions).ok, `${ROOMS[start].name} ${candidate.label}`)
  }
})
