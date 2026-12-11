import { scene, type Role, type Scene } from './dialogue.ts'
import { type DrawResult, SINGLE_LOCK_TIME } from './quit.ts'
import { countdown, deadline, duration, MINUTE } from './time.ts'

export type Window = { start: number; end: number }
export type Schedule = { enabled: boolean; from: number; to: number }
export type GateConfig = { schedule: Schedule; quotas: Record<string, number>; protectedApps: string[] }
export type AppUsage = { id: string; name: string; protected: boolean; usedMs: number | null }
export type Session = Window & { id: string; role: Role }
export type SingleLock = Session & { appId: string; appName: string }
export type GateHealth = 'demo' | 'ready' | 'stats' | 'setup' | 'interrupted'
export type GateSnapshot = {
  health: GateHealth
  usageAccess: boolean
  serviceEnabled: boolean
  serviceConnected: boolean
  batteryOptimizationExempt: boolean | null
  quotaResetAt: number | null
  quotaResetAvailableAt: number | null
  config: GateConfig
  apps: AppUsage[]
  scheduled: Window | null
  focus: Session | null
  temporary: Session | null
  locks: SingleLock[]
  event: Scene | null
}

export const defaultConfig: GateConfig = { schedule: { enabled: true, from: 22 * 60, to: 7 * 60 }, quotas: {}, protectedApps: [] }
export const active = <T extends Window>(window: T | null, now: number): T | null =>
  window && now >= window.start && now < window.end ? window : null

export function scheduleWindow(schedule: Schedule, now: number): Window | null {
  if (!schedule.enabled || schedule.from === schedule.to) return null
  function local(minutes: number, dayShift: number) {
    const date = new Date(now)
    date.setDate(date.getDate() + dayShift)
    date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
    return date.getTime()
  }
  const crossesMidnight = schedule.to < schedule.from
  const previousNight = crossesMidnight && now < local(schedule.from, 0)
  return active({
    start: local(schedule.from, previousNight ? -1 : 0),
    end: local(schedule.to, crossesMidnight && !previousNight ? 1 : 0),
  }, now)
}

export function validateConfig(config: GateConfig) {
  const { from, to } = config.schedule
  if (![from, to].every(time => Number.isInteger(time) && time >= 0 && time < 24 * 60) || from === to) {
    throw new Error('请设置不同的排班起止时间。')
  }
  if (Object.values(config.quotas).some(value => !Number.isInteger(value) || value < 1 || value > 1440)) {
    throw new Error('每款应用的配额应在 1–1440 分钟内。')
  }
}

export function validateSession(minutes: number) {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new Error('时长应在 1–1440 分钟内。')
}

export function availableApps(apps: AppUsage[], config: GateConfig, focus: Session | null, locks: SingleLock[], now: number) {
  if (active(focus, now)) return []
  return apps.filter(app => !app.protected && !config.protectedApps.includes(app.id) && config.quotas[app.id] > 0 &&
    !locks.some(lock => lock.appId === app.id && active(lock, now)))
}

export function chooseDraw(
  apps: AppUsage[], config: GateConfig, focus: Session | null, locks: SingleLock[],
  request: { id: string; at: number; role: Role }, now: number, ready: boolean, random: () => number,
): { result: DrawResult; lock?: SingleLock } {
  const end = request.at + SINGLE_LOCK_TIME
  if (!ready || !Number.isFinite(end) || now >= end) return { result: { status: 'failed' } }
  const choices = availableApps(apps, config, focus, locks, now)
  if (!choices.length) return { result: { status: 'empty' } }
  const app = choices[Math.floor(random() * choices.length)]
  const lock = { id: request.id, appId: app.id, appName: app.name, role: request.role, start: request.at, end }
  return { lock, result: { status: 'locked', appId: app.id, appName: app.name, endsAt: end } }
}

export function gateScene(snapshot: GateSnapshot, app: AppUsage, now: number, duty: Role): Scene | null {
  if (app.protected || snapshot.config.protectedApps.includes(app.id)) return null
  const quota = snapshot.config.quotas[app.id]
  const focus = active(snapshot.focus, now)
  if (focus && quota) return scene('gate.focus_blocked', duty, 'focus:' + focus.id + ':' + app.id, {
    app: app.name, scope: '娱乐', remaining: countdown(focus.end - now), endsAt: deadline(focus.end),
  })
  const temporary = active(snapshot.temporary, now)
  if (temporary && quota) return scene('gate.manual_start', duty, 'manual:block:' + temporary.id + ':' + app.id)
  const single = snapshot.locks.find(lock => lock.appId === app.id && active(lock, now))
  if (single) return scene('smoke.lock_blocked', duty, 'draw:' + single.id + ':' + app.id, {
    drawApp: app.name, singleLockRemaining: countdown(single.end - now), singleLockUntil: deadline(single.end),
  })
  const window = active(snapshot.scheduled, now)
  if (!quota || !window || app.usedMs === null || app.usedMs < quota * MINUTE) return null
  return scene('gate.blocked', duty, 'quota:' + window.start + ':' + app.id, {
    app: app.name, quota: duration(quota * MINUTE), used: duration(app.usedMs),
  })
}

export function managedApps(snapshot: GateSnapshot) {
  return snapshot.apps.filter(app => !app.protected && !snapshot.config.protectedApps.includes(app.id) &&
    snapshot.config.quotas[app.id] > 0)
}

export function gateConfigLocked(snapshot: GateSnapshot, now: number) {
  return !!(active(snapshot.focus, now) || active(snapshot.temporary, now) ||
    snapshot.locks.some(lock => active(lock, now)))
}

export function gateTransition(before: GateSnapshot, next: GateSnapshot, now: number, then: number, duty: Role): Scene | null {
  if (next.quotaResetAt != null && next.quotaResetAt !== before.quotaResetAt) {
    const apps = managedApps(next)
    return scene('gate.quota_reset', duty, 'quota:reset:' + next.quotaResetAt, {
      app: apps.length === 1 ? apps[0].name : '受控应用',
    })
  }
  const changed = next.apps.find(app => !app.protected && !next.config.protectedApps.includes(app.id) &&
    next.config.quotas[app.id] > 0 && (next.config.quotas[app.id] !== before.config.quotas[app.id] ||
      before.config.protectedApps.includes(app.id)))
  if (changed) return scene('gate.config_saved', duty, 'quota:config:' + now + ':' + changed.id, {
    app: changed.name, quota: duration(next.config.quotas[changed.id] * MINUTE),
  })
  if (before.health === 'interrupted' && next.health === 'ready') {
    return scene('gate.service_restored', duty, 'gate:restored:' + now)
  }
  const focus = active(next.focus, now)
  const previousFocus = active(before.focus, then)
  if (focus && focus.id !== previousFocus?.id) return scene('gate.focus_start', focus.role, focus.id + ':start', {
    scope: '娱乐', duration: duration(focus.end - focus.start), endsAt: deadline(focus.end),
  })
  if (previousFocus && !focus && now >= previousFocus.end) return scene('gate.focus_end', previousFocus.role, previousFocus.id + ':end', {
    scope: '娱乐', duration: duration(previousFocus.end - previousFocus.start),
  })
  const ended = before.locks.find(lock => lock.end > then && lock.end <= now)
  if (ended) return scene('smoke.lock_end', ended.role, ended.id + ':end', {
    drawApp: ended.appName, singleLockDuration: duration(ended.end - ended.start),
  })
  const temporary = active(next.temporary, now)
  const previousTemporary = active(before.temporary, then)
  if (temporary && temporary.id !== previousTemporary?.id) return scene('gate.manual_start', duty, temporary.id + ':start')
  if (previousTemporary && !temporary) return scene('gate.manual_end', duty, previousTemporary.id + ':end')
  if (!before.scheduled && next.scheduled) return scene('gate.schedule_start', duty, 'schedule:' + next.scheduled.start, {
    endsAt: deadline(next.scheduled.end),
  })
  if (before.scheduled && !next.scheduled) return scene('gate.schedule_end', duty, 'schedule:' + before.scheduled.end)
  return null
}
