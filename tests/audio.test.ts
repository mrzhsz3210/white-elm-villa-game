import assert from 'node:assert/strict'
import test from 'node:test'
import { effectsFor, heartbeatFor } from '../src/audio-cues.ts'
import { createGame, type GameEvent } from '../src/game/model.ts'
import { edgeTo } from '../src/game/world.ts'
import { previewPlan } from '../src/game/player.ts'
import { runTurn } from '../src/game/turn.ts'

const event = (id: string, facts: GameEvent['facts'] = {}, visibility: GameEvent['visibility'] = 'player'): GameEvent => ({
  id, turn: 1, facts, visibility, text: '',
})

test('door and crate cues follow successful changes, without leaking hidden events', () => {
  const cues = effectsFor([
    event('player.door_changed', { open: true }),
    event('crate.opened', { lid_opened: true, searched: false }),
    event('crate.opened', { lid_opened: false, searched: true }),
    event('crate.opened', { lid_opened: false, searched: false }),
    event('crate.closed'),
    event('player.door_changed', { open: false }),
    event('sound.heel_heard', { muffled: false }, 'postgame_or_author'),
  ])
  assert.deepEqual(cues.map(cue => cue.sample), ['door-open', 'crate-open', 'crate-rummage', 'crate-close', 'door-close'])
})

test('window effects play on completed climbs and respect silent movement', () => {
  const state = createGame('dawn', 'bedroom', 17, 'audio-window')
  const plan = [{ type: 'window', id: 'W_S1' }] as const
  const preview = previewPlan(state, [...plan])
  assert.ok(preview.ok)
  assert.equal(effectsFor(state.events).length, 0)
  const result = runTurn(state, [...plan])
  assert.ok(result.ok)
  assert.equal(effectsFor(result.state.events).filter(cue => cue.sample === 'window-climb').length, 1)
  state.creamUntil = 3
  const masked = runTurn(state, [...plan])
  assert.ok(masked.ok)
  assert.equal(effectsFor(masked.state.events).filter(cue => cue.sample === 'window-climb').length, 0)
})

test('heels require a public audible step and remain muffled across a closed door', () => {
  const state = createGame('dawn', 'bedroom', 17, 'audio-heels')
  state.hunters.myrrh.room = '2F_没药卧室'
  state.hunters.myrrh.lead = { room: '2F_走廊', source: 'pressure', through: 3 }
  const door = edgeTo('2F_没药卧室', '2F_走廊')!
  state.doors[door.id].open = true
  const near = runTurn(state, [{ type: 'wait' }])
  assert.ok(near.ok)
  assert.ok(effectsFor(near.state.events).some(cue => cue.sample === 'heels' && cue.muffled))
  state.room = 'B1_酒窖'
  const far = runTurn(state, [{ type: 'wait' }])
  assert.ok(far.ok)
  assert.equal(effectsFor(far.state.events).filter(cue => cue.sample === 'heels').length, 0)
})

test('a fully calm player has no pulse and increasing pressure shortens the heartbeat interval', () => {
  assert.equal(heartbeatFor({ sanity: 150, aura: 0, watch: null }), null)
  const mild = heartbeatFor({ sanity: 150, aura: 1, watch: null })
  const close = heartbeatFor({ sanity: 150, aura: 2, watch: null })
  const critical = heartbeatFor({ sanity: 12, aura: 0, watch: null })
  assert.ok(mild && close && critical && mild.interval > close.interval && close.interval > critical.interval)
})
