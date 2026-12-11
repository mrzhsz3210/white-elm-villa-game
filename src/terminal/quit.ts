import { events, isRole, scene, type Beat, type Role, type Scene } from './dialogue.ts'
import { countdown, DAY, dayKey, deadline, duration, MINUTE } from './time.ts'

export const MIN_SMOKE_GAP = 30 * MINUTE
export const SINGLE_LOCK_TIME = 15 * MINUTE
export const QUIT_STORAGE = 'white-elm.terminal.quit.v1'

export type DrawResult =
  | { status: 'locked'; appId: string; appName: string; endsAt: number }
  | { status: 'empty' | 'failed' }
type SmokeRecord = {
  id: string
  at: number
  early: boolean
  scene: Scene
  draw?: DrawResult | { status: 'pending' }
}
export type Rescue = { id: string; start: number; end: number; role: Role }
type Estimate = { daily: number; packSize: number; price: number }
export type QuitState = {
  version: 1
  anchor: number | null
  records: SmokeRecord[]
  rescue: Rescue | null
  wins: string[]
  milestones: Record<string, Scene>
  notice: Scene | null
  settings: { rescueMinutes: number; estimate: Estimate | null }
}

export const initialQuit: QuitState = {
  version: 1, anchor: null, records: [], rescue: null, wins: [], milestones: {}, notice: null,
  settings: { rescueMinutes: 5, estimate: null },
}
export const milestones = events.filter(event => event.storage === 'milestones' && !event.reserved)

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const time = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0
const beat = (value: unknown): value is Beat => object(value) && typeof value.key === 'string' &&
  object(value.variables) && Object.values(value.variables).every(item =>
    typeof item === 'string' || typeof item === 'number' && Number.isFinite(item))
const performance = (value: unknown): value is Scene => object(value) && typeof value.id === 'string' &&
  isRole(value.role) && (value.ending === undefined || beat(value.ending)) && beat(value)

export function readQuit(raw: string | null): QuitState {
  if (raw === null) return initialQuit
  const state: unknown = JSON.parse(raw)
  if (!object(state) || state.version !== 1 || (state.anchor !== null && !time(state.anchor)) ||
    !Array.isArray(state.records) || !state.records.every(record => object(record) &&
      typeof record.id === 'string' && time(record.at) && typeof record.early === 'boolean' && performance(record.scene) &&
      (record.draw === undefined || object(record.draw) && (
        ['pending', 'failed', 'empty'].includes(String(record.draw.status)) ||
        record.draw.status === 'locked' && typeof record.draw.appId === 'string' &&
          typeof record.draw.appName === 'string' && time(record.draw.endsAt)))) ||
    !Array.isArray(state.wins) || !state.wins.every(id => typeof id === 'string') ||
    !object(state.milestones) || !Object.values(state.milestones).every(performance) ||
    (state.notice !== null && !performance(state.notice)) ||
    (state.rescue !== null && !(object(state.rescue) && typeof state.rescue.id === 'string' && isRole(state.rescue.role) &&
      time(state.rescue.start) && time(state.rescue.end) && state.rescue.end > state.rescue.start)) ||
    !object(state.settings) || (state.settings.estimate !== null && !object(state.settings.estimate))) {
    throw new Error('戒烟记录格式无效。')
  }
  const saved = state as QuitState
  return saveQuitSettings(saved, saved.settings.rescueMinutes, saved.settings.estimate)
}

export function advanceQuit(state: QuitState, now: number, duty: Role): QuitState {
  let next = state
  const { rescue, anchor } = state
  if (rescue && now >= rescue.end) {
    const wins = state.wins.includes(rescue.id) ? state.wins : [...state.wins, rescue.id]
    next = { ...state, wins, rescue: null, notice: scene('craving.win', rescue.role, rescue.id + ':win', {
      duration: duration(rescue.end - rescue.start), wins: wins.length,
    }) }
  }
  if (anchor !== null) {
    for (const event of milestones) {
      const days = event.days ?? 1
      if (now - anchor < days * DAY || next.milestones[event.key]) continue
      next = { ...next, milestones: { ...next.milestones, [event.key]: scene(
        event.key, duty, 'milestone:' + event.key + ':' + anchor, { milestone: days + ' 天' },
      ) } }
    }
  }
  return next
}

export function setHistory(state: QuitState, at: number, now: number, duty: Role): QuitState {
  if (state.anchor !== null) return state
  if (!Number.isFinite(at) || at <= 0 || at > now) throw new Error('请选择过去的吸烟时间。')
  return advanceQuit({
    ...state, anchor: at, notice: scene('quit.start', duty, 'history:' + at),
  }, now, duty)
}

export function beginRescue(state: QuitState, id: string, now: number, duty: Role): QuitState {
  const next = advanceQuit(state, now, duty)
  if (next.rescue || next.wins.includes(id) || next.notice?.id === id + ':stop') return next
  return { ...next, rescue: { id, start: now, end: now + next.settings.rescueMinutes * MINUTE, role: duty } }
}

export function stopRescue(state: QuitState, now: number, duty: Role): QuitState {
  const next = advanceQuit(state, now, duty)
  const rescue = next.rescue
  if (!rescue) return next
  return { ...next, rescue: null, notice: scene('craving.stop', rescue.role, rescue.id + ':stop', {
    elapsed: duration(now - rescue.start),
  }) }
}

const relayRoles: Role[] = ['myrrh', 'fennel', 'tonka']
export function rescueScene(rescue: Rescue, now: number): Scene {
  const total = rescue.end - rescue.start
  const elapsed = Math.max(0, now - rescue.start)
  const segment = Math.min(3, Math.floor(4 * elapsed / total))
  return segment === 0
    ? scene('craving.start', rescue.role, rescue.id + ':start', { duration: duration(total) })
    : scene('craving.tick_' + segment * 25, relayRoles[segment - 1], rescue.id + ':tick:' + segment, {
      remaining: countdown(rescue.end - now), elapsed: duration(elapsed),
    })
}

export function todayCount(state: QuitState, now: number) {
  const today = dayKey(now)
  return state.records.reduce((count, record) => count + Number(dayKey(record.at) === today), 0)
}

export function registerSmoke(state: QuitState, id: string, now: number, duty: Role): QuitState {
  if (state.records.some(record => record.id === id)) return state
  const next = advanceQuit(state, now, duty)
  const previous = next.records[next.records.length - 1]
  const recordedAt = now
  const gap = next.anchor === null ? null : Math.max(0, recordedAt - next.anchor)
  const early = gap !== null && gap < MIN_SMOKE_GAP
  const elapsedGap = gap === null ? '' : duration(Math.floor(gap / 1000) * 1000)
  const variables = { todayCount: todayCount(next, recordedAt) + 1, nextEligibleAt: deadline(recordedAt + MIN_SMOKE_GAP) }
  const performance = next.rescue
    ? scene('quit.lapse_during_craving', next.rescue.role, id, { ...variables, elapsed: duration(now - next.rescue.start) })
    : gap === null
      ? scene('smoke.first', duty, id, variables)
      : scene(early ? previous?.early ? 'smoke.early_again' : 'smoke.early' : 'quit.lapse', duty, id, {
        ...variables, gap: elapsedGap, previousStreak: elapsedGap, shortfall: duration(MIN_SMOKE_GAP - gap),
      })
  const record: SmokeRecord = { id, at: recordedAt, early, scene: performance, draw: early ? { status: 'pending' } : undefined }
  return { ...next, records: [...next.records, record], anchor: recordedAt, rescue: null, notice: performance }
}

export function settleDraw(state: QuitState, id: string, result: DrawResult): QuitState {
  const record = state.records.find(entry => entry.id === id)
  if (!record || record.draw?.status !== 'pending') return state
  const ending: Beat = result.status === 'locked'
    ? { key: 'smoke.draw_locked', variables: {
      drawApp: result.appName, singleLockDuration: duration(SINGLE_LOCK_TIME), singleLockUntil: deadline(result.endsAt),
    } }
    : { key: result.status === 'empty' ? 'smoke.draw_empty' : 'smoke.draw_failed', variables: {} }
  const complete = { ...record.scene, ending }
  return {
    ...state, records: state.records.map(entry => entry.id === id ? { ...entry, draw: result, scene: complete } : entry),
    notice: state.notice?.id === id ? complete : state.notice,
  }
}

export function saveQuitSettings(state: QuitState, rescueMinutes: number, estimate: Estimate | null): QuitState {
  if (!Number.isInteger(rescueMinutes) || rescueMinutes < 1 || rescueMinutes > 120) throw new Error('急救时长应在 1–120 分钟内。')
  if (estimate && (!Number.isFinite(estimate.daily) || estimate.daily < 0 || estimate.daily > 200 ||
    !Number.isInteger(estimate.packSize) || estimate.packSize < 1 || estimate.packSize > 200 ||
    !Number.isFinite(estimate.price) || estimate.price < 0 || estimate.price > 10000)) {
    throw new Error('请检查日均支数、每包支数和包价。')
  }
  return { ...state, settings: { rescueMinutes, estimate } }
}

export function savings(state: QuitState, now: number) {
  const estimate = state.settings.estimate
  if (!estimate || state.anchor === null) return null
  const avoided = Math.max(0, Math.floor((now - state.anchor) / DAY * estimate.daily))
  return { avoided, amount: avoided / estimate.packSize * estimate.price }
}
