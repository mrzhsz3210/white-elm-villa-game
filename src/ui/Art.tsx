import { useState, type ReactNode } from 'react'
import { ART_ROOT } from '../presentation_map.ts'
import type { HunterId } from '../game/world.ts'

export type Glyph = 'map' | 'door' | 'window' | 'lock' | 'eye' | 'spark' | 'bag' | 'shoe' | 'sock' | 'person' | 'x' | 'arrow' | 'archive' | 'more' | 'moon' | 'sun' | 'volume' | 'mute' | 'sliders'
const STROKES: Record<Glyph, ReactNode> = {
  map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15m6-12v15"/></>,
  door: <><path d="M4 21h16M7 20V3h10v17"/><path d="M14 12h.1"/></>,
  window: <><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M12 4v16M4 12h16"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/></>,
  eye: <><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/></>,
  spark: <><path d="M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10z"/></>,
  bag: <><rect x="5" y="7" width="14" height="14" rx="3"/><path d="M9 7V5a3 3 0 0 1 6 0v2m-6 7h6"/></>,
  shoe: <path d="M18 4c2 2 2 5 2 7v8h-2l-1-6c-2 0-3 4-6 6H3v-2c4-1 7-3 9-6z"/>,
  sock: <path d="M10 3h8v11c0 2-1 3-3 4l-6 3c-3 1-5-2-3-4l4-4zM10 6h8"/>,
  person: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
  x: <path d="m6 6 12 12M18 6 6 18"/>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  archive: <><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v6h8V4M8 20v-6h8v6"/></>,
  more: <><path d="M4 12h.1m7.9 0h.1m7.9 0h.1" strokeWidth="3"/></>,
  sliders: <path d="M4 6h5m4 0h7M9 3v6M4 12h10m4 0h2m-6-3v6M4 18h3m4 0h9m-9-3v6"/>,
  moon: <path d="M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10z"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>,
  volume: <><path d="M3 9v6h4l5 4V5L7 9H3z"/><path d="M16 9a4 4 0 0 1 0 6m2.5-8a7 7 0 0 1 0 10"/></>,
  mute: <><path d="M3 9v6h4l5 4V5L7 9H3z"/><path d="m16 10 5 4m0-4-5 4"/></>,
}

export function Icon({ name, size = 18 }: { name: Glyph; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{STROKES[name]}</svg>
}

export function Art({ file, tone, glyph = 'spark', label, className = '' }: {
  file?: string
  tone?: HunterId
  glyph?: Glyph
  label?: string
  className?: string
}) {
  const [failed, setFailed] = useState<string>()
  const show = file && failed !== file
  return <span className={`art ${tone ?? ''} ${className}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label || undefined}>
    <span className="art-placeholder"><Icon name={glyph} size={29}/></span>
    {show && <img src={ART_ROOT + file} alt="" draggable={false} onError={() => setFailed(file)} />}
  </span>
}
