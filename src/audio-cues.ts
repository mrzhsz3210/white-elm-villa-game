import type { GameEvent, GameState } from './game/model.ts'

export const AUDIO_SAMPLES = [
  'button', 'heartbeat', 'heel-1', 'heel-2', 'heel-3', 'door-open',
  'door-close', 'crate-open', 'crate-close', 'crate-rummage', 'window-climb',
] as const
export type AudioSample = typeof AUDIO_SAMPLES[number]
export type Effect = { sample: AudioSample | 'heels'; gain: number; muffled?: boolean; rate?: number }
export type Pulse = { interval: number; gain: number }

export function heartbeatFor(state: Pick<GameState, 'sanity' | 'aura' | 'watch'>): Pulse | null {
  if (state.aura >= 3 || state.sanity <= 15) return { interval: 570, gain: .48 }
  if (state.watch || state.aura >= 2 || state.sanity <= 30) return { interval: 745, gain: .41 }
  if (state.aura === 1 || state.sanity <= 50) return { interval: 1060, gain: .32 }
  return null
}

function effect(event: GameEvent): Effect | undefined {
  const muffled = event.facts.muffled === true
  switch (event.id) {
    case 'player.door_changed':
      return event.facts.open === true ? { sample: 'door-open', gain: .57 } : { sample: 'door-close', gain: .58 }
    case 'sound.door_heard':
      return { sample: 'door-open', gain: muffled ? .31 : .42, muffled }
    case 'villa.lock_held':
      return { sample: 'door-close', gain: .31, muffled: true, rate: .88 }
    case 'villa.lock_broken':
    case 'tonka.arrived':
      return { sample: 'door-close', gain: .60, rate: .80 }
    case 'villa.departure_alarm':
      return event.facts.opened === true ? { sample: 'door-open', gain: .59 } : undefined
    case 'crate.opened':
      if (event.facts.lid_opened === true) return { sample: 'crate-open', gain: .57 }
      return event.facts.searched === true ? { sample: 'crate-rummage', gain: .47 } : undefined
    case 'crate.closed':
      return { sample: 'crate-close', gain: .57 }
    case 'sound.crate_lid':
      return { sample: event.facts.open === true ? 'crate-open' : 'crate-close', gain: .26, muffled: true }
    case 'player.window_climbed':
      return event.facts.silent === true ? undefined : { sample: 'window-climb', gain: .65 }
    case 'sound.heel_heard':
      return { sample: 'heels', gain: muffled ? .27 : .42, muffled }
  }
}

export function effectsFor(events: GameEvent[]): Effect[] {
  return events.filter(event => event.visibility === 'player').flatMap(event => {
    const sound = effect(event)
    return sound ? [sound] : []
  })
}
