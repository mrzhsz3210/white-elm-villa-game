import type { Role, Scene } from './dialogue.ts'

type Art = 'duty' | 'first-release' | 'quota' | 'temporary' | 'focus' | 'rescue' | 'return'

export function artwork(role: Role, scene: Art) {
  return import.meta.env.BASE_URL + 'assets/terminal-art/' + role + '-' + scene + '.webp'
}

export function sceneArtwork(value: Scene) {
  const key = value.key
  if (key === 'gate.app_first_release') return artwork(value.role, 'first-release')
  if (key === 'gate.blocked' || key === 'gate.warning') return artwork(value.role, 'quota')
  if (key === 'gate.manual_start' || key === 'gate.manual_end') return artwork(value.role, 'temporary')
  if (key.startsWith('gate.focus_') || key === 'smoke.lock_blocked') return artwork(value.role, 'focus')
  if (key.startsWith('craving.')) return artwork(value.role, 'rescue')
  if (key === 'villa.return_ending') return artwork(value.role, 'return')
}
