import { Capacitor, registerPlugin } from '@capacitor/core'
import { decodeLibrary, type Library, type Role } from './dialogue.ts'
import {
  active, chooseDraw, defaultConfig, gateConfigLocked, managedApps, scheduleWindow, validateConfig, validateSession,
  type AppUsage, type GateConfig, type GateSnapshot, type Session, type SingleLock,
} from './gate.ts'
import { type DrawResult } from './quit.ts'
import { MINUTE } from './time.ts'

type StartSession = { id: string; minutes: number; role: Role }
type DrawRequest = { id: string; at: number; role: Role }
type PhoneSetting = 'usage' | 'service' | 'battery' | 'app'
export type LocalRestore = { id: string; quit: string | null; villa: string | null; reading: string | null; sound: string | null }
type NativeGate = {
  snapshot(): Promise<GateSnapshot>
  configure(options: { config: GateConfig }): Promise<GateSnapshot>
  resetQuotaUsage(): Promise<GateSnapshot>
  startFocus(options: StartSession): Promise<GateSnapshot>
  startTemporary(options: StartSession): Promise<GateSnapshot>
  stopTemporary(): Promise<GateSnapshot>
  draw(options: DrawRequest): Promise<DrawResult>
  openSettings(options: { kind: PhoneSetting }): Promise<void>
  readLibrary(): Promise<{ library: unknown }>
  writeLibrary(options: { library: Library }): Promise<void>
  restoreSetup(options: { config: GateConfig; library: Library; local: LocalRestore }): Promise<void>
  readLocalRestore(): Promise<{ local: LocalRestore | null }>
  saveLocalRestore(options: { local: LocalRestore }): Promise<void>
}
const gate = registerPlugin<NativeGate>('TerminalGate')
export const onAndroid = Capacitor.getPlatform() === 'android'
const PREVIEW_KEY = 'white-elm.terminal.preview.v1'
const LIBRARY_KEY = 'white-elm.terminal.library.v1'
type Preview = {
  config: GateConfig
  focus: Session | null
  temporary: Session | null
  locks: SingleLock[]
  draws: Record<string, DrawResult>
}
const exampleApps: AppUsage[] = [
  { id: 'demo.video', name: '视频', protected: false, usedMs: 38 * MINUTE },
  { id: 'demo.stream', name: '直播', protected: false, usedMs: 26 * MINUTE },
  { id: 'demo.arcade', name: '游戏', protected: false, usedMs: 14 * MINUTE },
  { id: 'demo.phone', name: '电话', protected: true, usedMs: null },
]

function loadPreview(): Preview {
  const saved = localStorage.getItem(PREVIEW_KEY)
  return saved ? JSON.parse(saved) : {
    config: { ...defaultConfig, quotas: { 'demo.video': 40, 'demo.stream': 45, 'demo.arcade': 25 } },
    focus: null, temporary: null, locks: [], draws: {},
  }
}

function snapshot(state: Preview, now = Date.now()): GateSnapshot {
  return {
    health: 'demo', usageAccess: false, serviceEnabled: false, serviceConnected: false, batteryOptimizationExempt: null,
    quotaResetAt: null, quotaResetAvailableAt: null,
    config: state.config, apps: exampleApps, focus: state.focus, temporary: state.temporary,
    scheduled: scheduleWindow(state.config.schedule, now), locks: state.locks.filter(lock => lock.end > now), event: null,
  }
}

function savePreview(preview: Preview) {
  localStorage.setItem(PREVIEW_KEY, JSON.stringify(preview))
  return snapshot(preview)
}

export const gatePlatform = {
  async snapshot() { return onAndroid ? gate.snapshot() : snapshot(loadPreview()) },
  resetQuotaUsage: () => gate.resetQuotaUsage(),
  async configure(config: GateConfig) {
    validateConfig(config)
    if (onAndroid) return gate.configure({ config })
    const preview = loadPreview()
    const now = Date.now()
    if (gateConfigLocked(snapshot(preview, now), now)) throw new Error('临时管控和锁定结束后可修改管控清单。')
    return savePreview({ ...preview, config })
  },
  async startFocus(request: StartSession) {
    validateSession(request.minutes)
    if (onAndroid) return gate.startFocus(request)
    const preview = loadPreview()
    const start = Date.now()
    return active(preview.focus, start) || preview.focus?.id === request.id ? snapshot(preview) : savePreview({
      ...preview, focus: { id: request.id, role: request.role, start, end: start + request.minutes * MINUTE },
    })
  },
  async startTemporary(request: StartSession) {
    validateSession(request.minutes)
    if (onAndroid) return gate.startTemporary(request)
    const preview = loadPreview()
    const start = Date.now()
    if (!managedApps(snapshot(preview, start)).length) throw new Error('请先在设置中添加受控应用。')
    return active(preview.temporary, start) || preview.temporary?.id === request.id ? snapshot(preview) : savePreview({
      ...preview, temporary: { id: request.id, role: request.role, start, end: start + request.minutes * MINUTE },
    })
  },
  async stopTemporary() {
    if (onAndroid) return gate.stopTemporary()
    return savePreview({ ...loadPreview(), temporary: null })
  },
  async draw(request: DrawRequest): Promise<DrawResult> {
    if (onAndroid) return gate.draw(request)
    const preview = loadPreview()
    const stored = preview.draws[request.id]
    if (stored) return stored
    const now = Date.now()
    const period = scheduleWindow(preview.config.schedule, now)
    const eligible = exampleApps.filter(app => !period || app.usedMs === null || app.usedMs < preview.config.quotas[app.id] * MINUTE)
    const blocker = active(preview.focus, now) ?? active(preview.temporary, now)
    const { result, lock } = chooseDraw(eligible, preview.config, blocker, preview.locks, request, now, true, Math.random)
    savePreview({
      ...preview, draws: { ...preview.draws, [request.id]: result },
      locks: [...preview.locks.filter(lock => lock.end > now), ...(lock ? [lock] : [])],
    })
    return result
  },
  openSettings: (kind: PhoneSetting) => gate.openSettings({ kind }),
}

export async function restoreSetup(config: GateConfig, library: Library, local: LocalRestore) {
  validateConfig(config)
  if (onAndroid) { await gate.restoreSetup({ config, library, local }); return }
  const previous = loadPreview()
  const now = Date.now()
  if (gateConfigLocked(snapshot(previous, now), now)) throw new Error('临时管控和锁定结束后可恢复管控配置。')
  const libraryBefore = localStorage.getItem(LIBRARY_KEY)
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(library))
  try { savePreview({ ...previous, config }) }
  catch (error) {
    if (libraryBefore === null) localStorage.removeItem(LIBRARY_KEY)
    else localStorage.setItem(LIBRARY_KEY, libraryBefore)
    throw error
  }
}

export async function readLocalRestore() {
  return onAndroid ? (await gate.readLocalRestore()).local : null
}

export async function persistLocalRestore(local: LocalRestore) {
  if (onAndroid) await gate.saveLocalRestore({ local })
}

export async function loadLibrary() {
  return decodeLibrary(onAndroid ? (await gate.readLibrary()).library : JSON.parse(localStorage.getItem(LIBRARY_KEY) ?? 'null'))
}

export async function persistLibrary(library: Library) {
  if (onAndroid) await gate.writeLibrary({ library })
  else localStorage.setItem(LIBRARY_KEY, JSON.stringify(library))
}
