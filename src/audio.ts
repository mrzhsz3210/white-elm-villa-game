import { AUDIO_SAMPLES, type AudioSample, type Effect, type Pulse } from './audio-cues.ts'

const AUDIO_SETTINGS_KEY = 'white-elm.sound-effects'
const MASTER_VOLUME = .67
const HEELS = ['heel-1', 'heel-2', 'heel-3'] as const
type Bus = 'button' | 'pulse' | 'turn'
type Voice = { source: AudioBufferSourceNode; gain: GainNode; bus: Bus }

export function readSoundSetting(): boolean {
  try { return localStorage.getItem(AUDIO_SETTINGS_KEY) !== 'off' }
  catch { return true }
}

export function saveSoundSetting(enabled: boolean) {
  try { localStorage.setItem(AUDIO_SETTINGS_KEY, enabled ? 'on' : 'off') }
  catch { /* The mute control still applies to the current window. */ }
}

export class GameAudio {
  private context?: AudioContext
  private master?: GainNode
  private buffers = new Map<AudioSample, Promise<AudioBuffer | null>>()
  private voices = new Set<Voice>()
  private pulse: Pulse | null = null
  private timer?: number
  private generation = 0
  private turnGeneration = 0
  private pulseGeneration = 0
  private heelIndex = 0
  private lastClick = -Infinity

  constructor(private enabled: boolean) {}

  unlock() {
    if (!this.enabled || document.hidden || typeof AudioContext === 'undefined') return
    if (!this.context) {
      try {
        this.context = new AudioContext({ latencyHint: 'interactive' })
        this.master = this.context.createGain()
        this.master.gain.value = MASTER_VOLUME
        this.master.connect(this.context.destination)
      } catch { return }
      for (const sample of AUDIO_SAMPLES) void this.buffer(sample, this.context)
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => {})
    this.schedulePulse()
  }

  setEnabled(enabled: boolean) {
    if (this.enabled === enabled) return
    this.enabled = enabled
    if (enabled) this.unlock()
    else this.silence()
  }

  click() {
    this.unlock()
    if (!this.enabled) return
    const now = performance.now()
    if (now - this.lastClick < 36) return
    this.lastClick = now
    const start = this.context?.currentTime ?? 0
    void this.play('button', 'button', start, { gain: .28 })
  }

  setPulse(value: Pulse | null) {
    if (this.pulse?.interval === value?.interval && this.pulse?.gain === value?.gain) return
    this.pulse = value
    if (value) {
      this.clearTimer()
      this.schedulePulse()
    } else {
      this.stopPulse()
    }
  }

  playTurn(cues: Effect[]) {
    this.stopTurn()
    if (!this.context) return
    let when = this.context.currentTime + .065
    for (const cue of cues) {
      if (cue.sample === 'heels') {
        const left = HEELS[this.heelIndex++ % HEELS.length]
        const right = HEELS[this.heelIndex++ % HEELS.length]
        void this.play(left, 'turn', when, cue)
        void this.play(right, 'turn', when + .23, { ...cue, gain: cue.gain * .8 })
        when += .48
      } else {
        void this.play(cue.sample, 'turn', when, cue)
        when += cue.sample === 'window-climb' ? .49 : .24
      }
    }
  }

  stopTurn() {
    this.turnGeneration += 1
    this.stopVoices('turn')
  }

  visibilityChanged() {
    if (document.hidden) this.silence()
    else this.unlock()
  }

  dispose() {
    this.silence()
    const previous = this.context
    this.context = undefined
    this.master = undefined
    this.buffers.clear()
    if (previous && previous.state !== 'closed') void previous.close().catch(() => {})
  }

  private clearTimer() {
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    this.timer = undefined
  }

  private schedulePulse() {
    if (!this.pulse || !this.enabled || !this.context || document.hidden || this.timer !== undefined) return
    this.timer = window.setTimeout(() => {
      this.timer = undefined
      if (!this.pulse || !this.context || !this.enabled || document.hidden) return
      if (this.context.state === 'running') {
        void this.play('heartbeat', 'pulse', this.context.currentTime, { gain: this.pulse.gain })
      }
      this.schedulePulse()
    }, this.pulse.interval)
  }

  private stopPulse() {
    this.pulseGeneration += 1
    this.clearTimer()
    this.stopVoices('pulse')
  }

  private silence() {
    this.generation += 1
    this.clearTimer()
    this.stopVoices()
  }

  private stopVoices(bus?: Bus) {
    const context = this.context
    if (!context) return
    for (const voice of this.voices) {
      if (bus && voice.bus !== bus) continue
      const now = context.currentTime
      voice.gain.gain.setTargetAtTime(0, now, .007)
      try { voice.source.stop(now + .024) } catch { /* Already ended. */ }
    }
  }

  private buffer(sample: AudioSample, context: AudioContext) {
    const loaded = this.buffers.get(sample)
    if (loaded) return loaded
    const request = fetch(`${import.meta.env.BASE_URL}assets/audio/${sample}.wav`)
      .then(response => {
        if (!response.ok) return null
        return response.arrayBuffer()
      })
      .then(bytes => bytes ? context.decodeAudioData(bytes) : null)
      .catch(() => null)
    this.buffers.set(sample, request)
    return request
  }

  private async play(sample: AudioSample, bus: Bus, when: number, effect: Omit<Effect, 'sample'>) {
    const context = this.context
    const master = this.master
    if (!context || !master || !this.enabled || document.hidden) return
    const generation = this.generation
    const turn = this.turnGeneration
    const pulse = this.pulseGeneration
    const buffer = await this.buffer(sample, context)
    if (!buffer || this.context !== context || !this.enabled || document.hidden || generation !== this.generation ||
        (bus === 'turn' && turn !== this.turnGeneration) || (bus === 'pulse' && pulse !== this.pulseGeneration)) return
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = buffer
    source.playbackRate.value = effect.rate ?? 1
    gain.gain.value = effect.gain
    const filter = effect.muffled ? context.createBiquadFilter() : undefined
    if (filter) {
      filter.type = 'lowpass'
      filter.frequency.value = 1730
      filter.Q.value = .43
      source.connect(filter)
      filter.connect(gain)
    } else source.connect(gain)
    gain.connect(master)
    const voice: Voice = { source, gain, bus }
    this.voices.add(voice)
    source.onended = () => {
      this.voices.delete(voice)
      source.disconnect()
      filter?.disconnect()
      gain.disconnect()
    }
    source.start(Math.max(context.currentTime, when))
  }
}
