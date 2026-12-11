import type { Reading } from '../story.ts'
import { readSoundSetting } from '../audio.ts'

export const VILLA_READING_KEY = 'white-elm.reading'
export type VillaPreferences = { reading: Reading; sound: boolean }

export function readVillaPreferences(): VillaPreferences {
  let reading: Reading = 'immersive'
  try { if (localStorage.getItem(VILLA_READING_KEY) === 'concise') reading = 'concise' }
  catch { /* Default to the immersive story mode. */ }
  return { reading, sound: readSoundSetting() }
}
