import {
  TURNS_TO_DAWN, collected, emit, hasShadow, isSealed, random, turnNumber,
  type Action, type GameState,
} from './model.ts'
import { HUNTERS, ROOMS, isRoom } from './world.ts'
import { cloneGame, finish, loseSanity, noise, reaches, restore, RuleError, turnContext, type TurnContext } from './mechanics.ts'
import { hunt, myrrhScent } from './hunters.ts'
import { act, crateHasScent, previewPlan } from './player.ts'

function labelMovementScene(s: GameState, covered: boolean) {
  const movement = s.events.find(event => event.turn === turnNumber(s) && event.id === 'player.moved')
  if (!movement) return
  const { myrrh, fennel, tonka } = s.hunters
  const upstairs = isRoom(myrrh.room) && ROOMS[myrrh.room].floor === '2F'
  const east = fennel.room === '1F_东走廊'
  const hall = tonka.room === '1F_门厅'
  const floor = ROOMS[s.room].floor
  const scenes = [
    [upstairs && east && hall, 'cross.all.hunters.different'],
    [myrrh.room === '2F_没药卧室' && s.room === '1F_门厅', 'cross.myrrh.bedroom.player.hall'],
    [east && s.room === '1F_西走廊', 'cross.fennel.east.player.west'],
    [hall && floor === '2F', 'cross.tonka.hall.player.upstairs'],
    [myrrh.room === '2F_走廊' && floor === '1F', 'cross.myrrh.upstairs.player.down'],
    [covered || s.sightings.some(sight => sight.hunter === 'fennel'), 'ambient.fennel.control'],
    [s.watch || s.sightings.some(sight => sight.hunter === 'myrrh'), 'ambient.myrrh.control'],
  ] as const
  const scene = scenes.find(([fits]) => fits)
  if (scene) movement.facts.narrative_scene = scene[1]
}

type Result = { ok: true; state: GameState } | { ok: false; message: string }

function playerPhase(s: GameState, plan: Action[], ctx: TurnContext) {
  let actions = plan
  if (s.sanity <= 50) {
    const threshold = s.sanity < 30 ? 2 / 3 : 1 / 3
    const roll = random(s)
    emit(s, 'dice.mistake', '低理智失误判定。', { roll, threshold })
    if (roll < threshold) {
      const last = actions[actions.length - 1]
      if (actions.length > 1 && !['front', 'grass'].includes(last.type)) {
        actions = actions.slice(0, -1)
        emit(s, 'player.mistake', '最后一项动作失手了。', { action_type: last.type })
      } else emit(s, 'player.mistake', '动作照常完成，但惊起了一声响。', { action_type: last.type })
      noise(s, s.room)
    }
  }
  for (const action of actions) {
    if (s.ending) break
    try {
      act(s, action, ctx)
      const location = s.hunters.fennel.room
      if (isRoom(location) && !isSealed(s) && reaches(s, s.room, location)) ctx.fennelSeen = true
    } catch (error) {
      if (!(error instanceof RuleError)) throw error
      emit(s, 'player.action_interrupted', error.message, { action_type: action.type })
    }
  }
}

function exposurePhase(s: GameState, ctx: TurnContext, covered: boolean) {
  if (!hasShadow(s)) {
    if (ctx.direct) return finish(s, 'captured', 'sight', true, ctx.direct)
    if (ctx.searchedBy) return finish(s, 'captured', 'searched', true, ctx.searchedBy)
  }
  if (s.hunters.fennel.room === s.room && !isSealed(s)) {
    return finish(s, 'captured', 'sense', true, 'fennel')
  }
  const old = s.aura
  s.aura = covered ? Math.min(3, old + 1) : s.scarfUntil >= turnNumber(s) ? Math.max(0, old - 1) : 0
  if (covered || s.aura !== old) emit(s, 'fennel.aura.sampled', '', { aura: s.aura, covered, hunter_id: 'fennel' })
  if (s.aura === 3) finish(s, 'captured', 'aura', true, 'fennel')
}

function environmentPhase(s: GameState, ctx: TurnContext, covered: boolean) {
  const scent = myrrhScent(s)
  const held = crateHasScent(s)
  if (scent.active || scent.decoy || s.curse || held) {
    const source = s.curse ? 'myrrh_curse' : held ? 'crate_scent' : scent.decoy ? 'myrrh_decoy' : 'myrrh_scent'
    loseSanity(s, ctx, 10, source, held ? '合上的木箱里香气散不出去。' : '没药的香气使意识一阵发沉。')
  }
  if (s.ending) return
  if (ctx.fennelSeen) loseSanity(s, ctx, 20, 'fennel_sight', '茴香的透明高跟鞋折出冷光，视野陡然发紧。')
  if (s.ending) return
  if (!ctx.lost) {
    if (!hasShadow(s)) s.charge = Math.min(3, s.charge + 1)
    if (!covered && !s.curse) restore(s, 5, 'rest')
  }
  if (s.mode === 'dawn' && turnNumber(s) === TURNS_TO_DAWN) finish(s, 'dawn', 'dawn', true)
}

export function runTurn(state: GameState, actions: Action[]): Result {
  if (!actions.length) return { ok: false, message: '先选一项行动，或原地待机。' }
  const validation = previewPlan(state, actions)
  if (!validation.ok) return validation
  const next = cloneGame(state)
  const t = turnNumber(next)
  const ctx = turnContext()
  next.signals = []
  next.sightings = []
  playerPhase(next, actions, ctx)
  if (!next.ending) {
    if (next.scarfUntil < t) next.scarfUntil = 0
    if (next.creamUntil < t) next.creamUntil = 0
    if (next.maskUntil < t) next.maskUntil = 0
    next.trails = next.trails.filter(trail => trail.turn + 1 >= t)
    next.noises = next.noises.filter(sound => sound.through >= t)
    next.traps = next.traps.filter(trap => !trap.through || trap.through >= t)
    for (const id of HUNTERS) next.hunters[id].trailSeen = next.hunters[id].trailSeen.filter(key => Number(key.split(':')[0]) + 1 >= t)
    const covered = hunt(next, ctx)
    labelMovementScene(next, covered)
    exposurePhase(next, ctx, covered)
    if (!next.ending) environmentPhase(next, ctx, covered)
  }
  next.completed = t
  return { ok: true, state: next }
}

export function surrender(state: GameState): GameState {
  if (state.ending) return state
  const s = cloneGame(state)
  const floor = ROOMS[s.room].floor
  const alone = HUNTERS.every(hunter => {
    const h = s.hunters[hunter].room
    return h === '宅邸外围' || ROOMS[h].floor !== floor
  })
  const nearlyWon = s.mode === 'dawn' &&
    (s.completed === TURNS_TO_DAWN - 1 || (s.room === '1F_门厅' && collected(s).length === 6))
  const id = s.completed === 0 ? 'instant_surrender' : nearlyWon && alone ? 'mind_control' : 'surrender'
  finish(s, id, 'surrender', false)
  return s
}
