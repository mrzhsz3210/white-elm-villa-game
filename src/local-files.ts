import { registerPlugin } from '@capacitor/core'

type FileResult = { ok: boolean; text?: string }
export const NativeFiles = registerPlugin<{
  save(options: { name: string; text: string; mime?: string }): Promise<FileResult>
  open(): Promise<FileResult>
}>('SnapshotFiles')

export function downloadText(name: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}
