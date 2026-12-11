import { AUDIO_SETTINGS_KEY } from '../audio.ts'
import { VILLA_READING_KEY, type VillaPreferences } from '../game/preferences.ts'
import { importSnapshot, readLocal, serializeSnapshot, VILLA_SAVE_KEY } from '../game/saves.ts'
import { decodeLibrary, decodePackFile, type Library } from './dialogue.ts'
import { validateConfig, type GateConfig } from './gate.ts'
import { persistLocalRestore, readLocalRestore, restoreSetup, type LocalRestore } from './platform.ts'
import { QUIT_STORAGE, readQuit, type QuitState } from './quit.ts'
import { newId } from './time.ts'

const format = 'white-elm-terminal'
const RESTORE_KEY = 'white-elm.terminal.local-restore.v1'
export const BACKUP_LIMIT = 16 * 1024 * 1024
export type Backup = {
  format: typeof format; version: 1; createdAt: number
  gate: GateConfig; library: Library; quit: QuitState; villa: string | null; display: VillaPreferences
}

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export function createBackup(gate: GateConfig, library: Library, quit: QuitState, display: VillaPreferences): Backup {
  const villa = readLocal()
  return {
    format, version: 1, createdAt: Date.now(), gate, library, quit, display,
    villa: villa ? serializeSnapshot(villa) : null,
  }
}

export function decodeBackup(text: string): Backup {
  if (new TextEncoder().encode(text).byteLength > BACKUP_LIMIT) throw new Error('备份文件超过 16 MB。')
  let data: unknown
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')) }
  catch { throw new Error('请选取有效的白榆终端 JSON 备份。') }
  if (!object(data) || data.format !== format || data.version !== 1 ||
    typeof data.createdAt !== 'number' || !Number.isFinite(data.createdAt) ||
    !object(data.gate) || !object(data.gate.schedule) || typeof data.gate.schedule.enabled !== 'boolean' ||
    !object(data.gate.quotas) || !Array.isArray(data.gate.protectedApps) ||
    !data.gate.protectedApps.every(id => typeof id === 'string') ||
    !object(data.library) || !object(data.quit) || (data.villa !== null && typeof data.villa !== 'string') ||
    !object(data.display) || !['immersive', 'concise'].includes(String(data.display.reading)) ||
    typeof data.display.sound !== 'boolean') throw new Error('这份白榆终端备份缺少数据或版本不兼容。')
  const gate = data.gate as GateConfig
  validateConfig(gate)
  const library = decodeLibrary(data.library)
  if (data.library.draft !== undefined) library.draft = decodePackFile(data.library.draft)
  const quit = readQuit(JSON.stringify(data.quit))
  const villa = data.villa === null ? null : serializeSnapshot(importSnapshot(data.villa))
  return {
    format, version: 1, createdAt: data.createdAt, gate, library, quit, villa,
    display: data.display as VillaPreferences,
  }
}

function write(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, value)
}

export function displayEntries(display: VillaPreferences): [string, string][] {
  return [[VILLA_READING_KEY, display.reading], [AUDIO_SETTINGS_KEY, display.sound ? 'on' : 'off']]
}

async function writeLocalRestore(local: LocalRestore, commit?: () => Promise<void>) {
  const entries: [string, string | null][] = [
    [QUIT_STORAGE, local.quit], [VILLA_SAVE_KEY, local.villa], [VILLA_READING_KEY, local.reading],
    [AUDIO_SETTINGS_KEY, local.sound], [RESTORE_KEY, local.id],
  ]
  const previous = entries.map(([key]) => [key, localStorage.getItem(key)] as const)
  try {
    for (const [key, value] of entries) write(key, value)
    await commit?.()
  } catch (error) {
    try {
      for (const [key] of previous) localStorage.removeItem(key)
      for (const [key, value] of previous) write(key, value)
    } catch { throw new Error('恢复备份中断，旧记录未能全部写回。请保留备份文件。') }
    throw error
  }
}

export async function restoreBackup(backup: Backup) {
  const local: LocalRestore = {
    id: newId(), quit: JSON.stringify(backup.quit), villa: backup.villa,
    reading: backup.display.reading, sound: backup.display.sound ? 'on' : 'off',
  }
  await writeLocalRestore(local, () => restoreSetup(backup.gate, backup.library, local))
}

export async function eraseLocalRecord(change: { quit: QuitState } | { villa: null }) {
  const local: LocalRestore = {
    id: newId(),
    quit: 'quit' in change ? JSON.stringify(change.quit) : localStorage.getItem(QUIT_STORAGE),
    villa: 'villa' in change ? null : localStorage.getItem(VILLA_SAVE_KEY),
    reading: localStorage.getItem(VILLA_READING_KEY),
    sound: localStorage.getItem(AUDIO_SETTINGS_KEY),
  }
  await writeLocalRestore(local, () => persistLocalRestore(local))
}

export async function recoverLocalBackup() {
  // Android commits the restore alongside its gate rules. Replay it if WebView was killed
  // before the last local write reached disk. A matching marker leaves any later edits intact.
  const local = await readLocalRestore()
  if (local && localStorage.getItem(RESTORE_KEY) !== local.id) await writeLocalRestore(local)
}
