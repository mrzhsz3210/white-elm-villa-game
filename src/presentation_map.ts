import type { GameEvent, EndingId } from './game/model.ts'
import { COLLECTIBLES, isRoom, itemDetail, type HunterId, type BagItem, type CollectibleId } from './game/world.ts'

type Cue = { portrait?: string; item_img?: string; cg_img?: string; fx?: 'watch' | 'sanity' | 'shadow' | 'dawn' }

export const PORTRAITS: Record<HunterId, string> = {
  myrrh: 'portrait_myrrh_tease.png', fennel: 'portrait_fennel_lock.png', tonka: 'portrait_tonka_hunt.png',
}
export const ART_ROOT = `${import.meta.env.BASE_URL}assets/art/`
export const EMBLEM = `${import.meta.env.BASE_URL}assets/villa-emblem.png`
export const COVER = 'cg_cover_villa.png'

export const PRESENTATION_MAP: Record<string, Cue> = {
  'myrrh.watch.started': { portrait: PORTRAITS.myrrh, fx: 'watch' },
  'player.shadow_started': { fx: 'shadow' },
  'sanity.lost': { fx: 'sanity' },
  'egg.crossdress.photo': { cg_img: 'cg_egg_crossdress_photo.png' },
}

export const ENDING_ART: Record<EndingId, Cue> = {
  dawn: { cg_img: 'cg_ending_dawn.png', fx: 'dawn' },
  early_escape: { cg_img: 'cg_ending_dawn.png', fx: 'dawn' },
  captured: { cg_img: 'cg_ending_captured.png' },
  exposed: { cg_img: 'cg_ending_captured.png' },
  sanity_collapse: { cg_img: 'cg_ending_captured.png' },
  surrender: { cg_img: 'cg_ending_captured.png' },
  instant_surrender: { cg_img: 'cg_ending_captured.png' },
  mind_control: { cg_img: 'cg_ending_captured.png' },
}

export function eventArt(event: GameEvent) {
  if (event.id === 'collectible.found') return COLLECTIBLES[event.facts.collectible_id as CollectibleId]?.art
  if (event.id === 'item.picked_up' || event.id === 'item.used' || event.id === 'item.thrown') {
    const id = event.facts.item_id as BagItem
    return id && itemDetail(id)?.art
  }
  return PRESENTATION_MAP[event.id]?.item_img
}

export function eventTone(event: GameEvent): HunterId | undefined {
  const owner = event.facts.hunter_id
  if (owner === 'myrrh' || owner === 'fennel' || owner === 'tonka') return owner
  if (typeof event.facts.item_id !== 'string' || isRoom(event.facts.item_id)) return undefined
  return itemDetail(event.facts.item_id as BagItem)?.owner
}
