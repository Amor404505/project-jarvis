import type {
  VoiceBackendStatus,
  VoiceEngineAdapter,
  VoiceEngineMode,
  VoiceSettings,
  VoiceState,
  VoiceTurnCallbacks,
  VoiceTurnStartOptions,
} from './types'

const VOICE_SETTINGS_KEY = 'jarvis_voice_settings_v1'

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  engineMode: 'auto',
  continuousMode: true,
  replyOutputMode: 'voice_and_text',
  inputDeviceId: 'default',
  outputDeviceId: 'default',
  speechRate: 1.0,
  asrProvider: 'auto',
  ttsProvider: 'auto',
}

export function loadVoiceSettings(): VoiceSettings {
  try {
    const raw = globalThis.localStorage?.getItem(VOICE_SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_VOICE_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<VoiceSettings>
    return {
      ...DEFAULT_VOICE_SETTINGS,
      ...parsed,
      speechRate:
        typeof parsed.speechRate === 'number' && parsed.speechRate >= 0.6 && parsed.speechRate <= 1.8
          ? parsed.speechRate
          : DEFAULT_VOICE_SETTINGS.speechRate,
    }
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS }
  }
}

export function saveVoiceSettings(settings: VoiceSettings): void {
  try {
    globalThis.localStorage?.setItem(VOICE_SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // ignore storage errors
  }
}

export function emitJarvisUiState(state: VoiceState | 'task_running' | 'task_success' | 'task_failed' | 'offline', detail?: string): void {
  const mapped = state === 'paused' ? 'idle' : state === 'error' ? 'task_failed' : state
  try {
    globalThis.window?.dispatchEvent(
      new CustomEvent('jarvis-state', {
        detail: { state: mapped, rawState: state, detail: detail ?? '' },
      }),
    )
    const win = globalThis.window as unknown as {
      jarvisDesktop?: { reportState?: (s: string, d?: string) => void }
    }
    win?.jarvisDesktop?.reportState?.(mapped, detail)
  } catch {
    // ignore non-browser test environments
  }
}

export function resolveEffectiveEngineMode(
  requested: VoiceEngineMode,
  backendStatus: VoiceBackendStatus | null,
  browserSpeechSupported: boolean,
  wsSupported: boolean,
): Exclude<VoiceEngineMode, 'auto'> {
  if (requested === 'browser-native') {
    return browserSpeechSupported ? 'browser-native' : wsSupported ? 'ws-server' : 'browser-native'
  }
  if (requested === 'ws-server') {
    return wsSupported ? 'ws-server' : 'browser-native'
  }
  // auto 策略：若后端已启用真实语音识别（非 mock）且浏览器支持 WS，则优先后端 WS；否则优先浏览器原生语音识别
  const hasRealBackendAsr =
    Boolean(backendStatus?.voice_enabled) &&
    Boolean(backendStatus?.default_asr && backendStatus.default_asr !== 'mock')
  if (hasRealBackendAsr && wsSupported) {
    return 'ws-server'
  }
  if (browserSpeechSupported) {
    return 'browser-native'
  }
  return 'ws-server'
}

export function float32ToPcm16(samples: Float32Array): ArrayBuffer {
  const buf = new ArrayBuffer(samples.length * 2)
  const view = new DataView(buf)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return buf
}

export function pcm24kToWavBlob(pcmBytes: Uint8Array, sampleRate = 24000): Blob {
  const header = new ArrayBuffer(44)
  const view = new DataView(header)
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i))
    }
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + pcmBytes.byteLength, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, pcmBytes.byteLength, true)
  const merged = new Uint8Array(44 + pcmBytes.byteLength)
  merged.set(new Uint8Array(header), 0)
  merged.set(pcmBytes, 44)
  return new Blob([merged], { type: 'audio/wav' })
}

export function formatMicPermissionError(err: unknown): string {
  const name = err instanceof Error ? err.name : ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return '麦克风权限被拒绝，请在浏览器地址栏允许麦克风访问后重试。'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '未检测到可用的麦克风输入设备，请检查硬件连接。'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return '麦克风正被其他程序占用，请关闭占用应用后重试。'
  }
  return err instanceof Error && err.message ? `语音采集异常：${err.message}` : '无法启动麦克风采集，请检查设备权限。'
}

type SpeechRecognitionCtor = new () => {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null
  onerror: ((ev: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = globalThis.window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w?.SpeechRecognition ?? w?.webkitSpeechRecognition ?? null
}

export class BrowserSpeechEngine implements VoiceEngineAdapter {
  readonly mode = 'browser-native' as const
  private recognition: InstanceType<SpeechRecognitionCtor> | null = null
  private activeTurnId = ''
  private stoppedManually = false
  private callbacks: VoiceTurnCallbacks | null = null
  private settingsGetter: () => VoiceSettings
  private currentUtterance: SpeechSynthesisUtterance | null = null

  constructor(settingsGetter: () => VoiceSettings) {
    this.settingsGetter = settingsGetter
  }

  isSupported(): boolean {
    return typeof globalThis.window !== 'undefined' && getSpeechRecognitionCtor() !== null
  }

  async startListening(options: VoiceTurnStartOptions, callbacks: VoiceTurnCallbacks): Promise<void> {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      callbacks.onStateChange('error', '当前浏览器不支持原生 SpeechRecognition，请切换至后端语音 WS 引擎或使用文字输入。')
      callbacks.onError('当前浏览器不支持原生语音识别（请使用 Edge/Chrome 或切换后端语音通道）。')
      return
    }
    this.stopPlayback()
    this.callbacks = callbacks
    this.stoppedManually = false
    this.activeTurnId = `br-${Date.now()}`

    // 先申请一次麦克风权限以尊重所选设备并提前暴露权限问题
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const s = this.settingsGetter()
        const constraints: MediaStreamConstraints = {
          audio: s.inputDeviceId && s.inputDeviceId !== 'default' ? { deviceId: { exact: s.inputDeviceId } } : true,
        }
        const stream = await navigator.mediaDevices.getUserMedia(constraints)
        stream.getTracks().forEach((t) => t.stop())
      } catch (err) {
        const msg = formatMicPermissionError(err)
        callbacks.onStateChange('error', msg)
        callbacks.onError(msg)
        return
      }
    }

    const rec = new Ctor()
    rec.lang = 'zh-CN'
    rec.continuous = false
    rec.interimResults = true

    let finalText = ''
    rec.onresult = (ev) => {
      let interim = ''
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i]
        const text = res[0]?.transcript ?? ''
        if (res.isFinal) {
          finalText += text
        } else {
          interim += text
        }
      }
      const preview = (finalText || interim).trim()
      if (preview) {
        callbacks.onPartialTranscript(preview)
      }
      if (finalText.trim()) {
        this.stoppedManually = true
        try {
          rec.stop()
        } catch {
          // ignore
        }
        callbacks.onFinalTranscript(finalText.trim(), this.activeTurnId)
      }
    }

    rec.onerror = (ev) => {
      if (this.stoppedManually) return
      const errCode = ev.error || 'unknown'
      const msg =
        errCode === 'not-allowed' || errCode === 'service-not-allowed'
          ? '麦克风权限被拒绝，请在浏览器设置中允许麦克风权限。'
          : errCode === 'no-speech'
            ? '未检测到有效语音输入，已结束本次聆听。'
            : `语音识别中断（${errCode}），可点击麦克风重试。`
      callbacks.onStateChange('error', msg)
      callbacks.onError(msg)
    }

    rec.onend = () => {
      if (!this.stoppedManually && !finalText.trim()) {
        callbacks.onStateChange('idle', '录音已结束')
      }
    }

    this.recognition = rec
    callbacks.onStateChange('listening', `正在聆听${options.continuousMode ? '（连续模式）' : ''}...`)
    rec.start()
  }

  async stopListening(): Promise<void> {
    this.stoppedManually = true
    try {
      this.recognition?.stop()
    } catch {
      // ignore
    }
    this.recognition = null
  }

  async interrupt(): Promise<void> {
    this.stopPlayback()
    await this.stopListening()
  }

  async speakText(text: string, callbacks?: Partial<VoiceTurnCallbacks>): Promise<void> {
    const clean = text.trim()
    if (!clean) return
    const synth = globalThis.window?.speechSynthesis
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      callbacks?.onError?.('当前环境不支持浏览器语音合成播放。')
      return
    }
    synth.cancel()
    return new Promise<void>((resolve) => {
      const utt = new SpeechSynthesisUtterance(clean)
      utt.lang = 'zh-CN'
      utt.rate = this.settingsGetter().speechRate
      this.currentUtterance = utt
      utt.onstart = () => {
        callbacks?.onSpeakingTextChange?.(clean)
        callbacks?.onStateChange?.('speaking', '正在语音播报回复...')
      }
      utt.onend = () => {
        this.currentUtterance = null
        callbacks?.onSpeakingTextChange?.(null)
        callbacks?.onStateChange?.('idle', '播报完成')
        resolve()
      }
      utt.onerror = () => {
        this.currentUtterance = null
        callbacks?.onSpeakingTextChange?.(null)
        callbacks?.onStateChange?.('error', '语音播报失败或已被中断')
        resolve()
      }
      synth.speak(utt)
    })
  }

  pausePlayback(): void {
    const synth = globalThis.window?.speechSynthesis
    if (synth?.speaking && !synth.paused) {
      synth.pause()
      this.callbacks?.onStateChange('paused', '语音播报已暂停')
    }
  }

  resumePlayback(): void {
    const synth = globalThis.window?.speechSynthesis
    if (synth?.paused) {
      synth.resume()
      this.callbacks?.onStateChange('speaking', '继续播报中...')
    }
  }

  stopPlayback(): void {
    try {
      globalThis.window?.speechSynthesis?.cancel()
    } catch {
      // ignore
    }
    if (this.currentUtterance) {
      this.currentUtterance = null
    }
  }

  dispose(): void {
    this.stoppedManually = true
    try {
      this.recognition?.abort()
    } catch {
      // ignore
    }
    this.recognition = null
    this.stopPlayback()
  }
}

export class WsVoiceEngine implements VoiceEngineAdapter {
  readonly mode = 'ws-server' as const
  private ws: WebSocket | null = null
  private mediaStream: MediaStream | null = null
  private audioCtx: AudioContext | null = null
  private processor: ScriptProcessorNode | null = null
  private activeTurnId = ''
  private callbacks: VoiceTurnCallbacks | null = null
  private settingsGetter: () => VoiceSettings
  private issueTicket: () => Promise<{ ticket: string }>
  private audioQueue: Blob[] = []
  private currentAudio: HTMLAudioElement | null = null
  private isPlayingAudio = false
  private playbackPaused = false
  private currentSegmentCodec = 'audio/mpeg'
  private currentSegmentSampleRate = 24000
  private segmentChunks: Uint8Array[] = []
  private ttsFinished = false

  constructor(settingsGetter: () => VoiceSettings, issueTicket: () => Promise<{ ticket: string }>) {
    this.settingsGetter = settingsGetter
    this.issueTicket = issueTicket
  }

  isSupported(): boolean {
    return (
      typeof globalThis.window !== 'undefined' &&
      typeof WebSocket !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia)
    )
  }

  private buildWsUrl(ticket: string): string {
    const proto = globalThis.window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${proto}//${globalThis.window.location.host}/api/voice/ws?ticket=${encodeURIComponent(ticket)}`
  }

  async startListening(options: VoiceTurnStartOptions, callbacks: VoiceTurnCallbacks): Promise<void> {
    this.stopPlayback()
    this.callbacks = callbacks
    this.activeTurnId = `ws-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    this.ttsFinished = false
    this.segmentChunks = []

    const settings = this.settingsGetter()
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio:
          settings.inputDeviceId && settings.inputDeviceId !== 'default'
            ? { deviceId: { exact: settings.inputDeviceId } }
            : true,
      })
    } catch (err) {
      const msg = formatMicPermissionError(err)
      callbacks.onStateChange('error', msg)
      callbacks.onError(msg)
      return
    }
    this.mediaStream = stream

    let ticket: string
    try {
      const res = await this.issueTicket()
      ticket = res.ticket
    } catch (err) {
      this.stopCaptureTracks()
      const msg = err instanceof Error ? err.message : '获取语音 WebSocket 票据失败'
      callbacks.onStateChange('error', msg)
      callbacks.onError(msg)
      return
    }

    const ws = new WebSocket(this.buildWsUrl(ticket))
    ws.binaryType = 'arraybuffer'
    this.ws = ws

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'start_turn',
          turnId: this.activeTurnId,
          conversationId: options.conversationId,
          mode: 'ptt',
          provider: options.provider && options.provider !== 'auto' ? options.provider : undefined,
          model: options.model || undefined,
          asr_provider: settings.asrProvider,
          tts_provider: settings.ttsProvider,
        }),
      )
      this.startPcmCapture(stream, ws)
      callbacks.onStateChange('listening', '正在录音（后端语音网关已连接）...')
    }

    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        this.segmentChunks.push(new Uint8Array(ev.data))
        return
      }
      if (typeof ev.data !== 'string') return
      try {
        const msg = JSON.parse(ev.data) as Record<string, unknown>
        const type = String(msg.type || '')
        if (type === 'conversation' && typeof msg.conversationId === 'number') {
          callbacks.onConversationAssigned(msg.conversationId, typeof msg.title === 'string' ? msg.title : undefined)
        } else if (type === 'asr_partial') {
          callbacks.onPartialTranscript(String(msg.text || ''))
        } else if (type === 'asr_final') {
          callbacks.onFinalTranscript(String(msg.text || ''), String(msg.turnId || this.activeTurnId))
          callbacks.onStateChange('thinking', '正在思考并调度工具...')
        } else if (type === 'llm_token') {
          callbacks.onAssistantToken(String(msg.text || ''), String(msg.turnId || this.activeTurnId))
        } else if (type === 'tts_start') {
          this.currentSegmentCodec = String(msg.codec || 'audio/mpeg')
          this.currentSegmentSampleRate = Number(msg.sampleRate || 24000)
          if (options.replyOutputMode !== 'text_only') {
            callbacks.onStateChange('speaking', '正在语音播报回复...')
          }
        } else if (type === 'tts_segment') {
          this.flushSegmentToQueue(options.replyOutputMode !== 'text_only')
          this.currentSegmentCodec = String(msg.codec || this.currentSegmentCodec)
          this.currentSegmentSampleRate = Number(msg.sampleRate || this.currentSegmentSampleRate)
          if (typeof msg.text === 'string') {
            callbacks.onSpeakingTextChange?.(msg.text)
          }
        } else if (type === 'tts_end') {
          this.flushSegmentToQueue(options.replyOutputMode !== 'text_only')
          this.ttsFinished = true
          if (!this.isPlayingAudio && this.audioQueue.length === 0) {
            callbacks.onSpeakingTextChange?.(null)
            callbacks.onStateChange('idle', '语音对话完成')
          }
        } else if (type === 'interrupted') {
          this.stopPlayback()
          callbacks.onStateChange('idle', '已打断当前语音回复')
        } else if (type === 'done') {
          callbacks.onDone((msg.data as Record<string, unknown>) || {})
        } else if (type === 'error') {
          const errMsg = String(msg.message || '语音网关处理失败')
          callbacks.onStateChange('error', errMsg)
          callbacks.onError(errMsg)
        }
      } catch {
        // ignore malformed json
      }
    }

    ws.onerror = () => {
      this.stopCaptureTracks()
      callbacks.onStateChange('error', '语音 WebSocket 连接异常中断，请重试。')
      callbacks.onError('语音 WebSocket 连接异常中断，请检查服务是否在线。')
    }

    ws.onclose = () => {
      this.stopCaptureTracks()
    }
  }

  private startPcmCapture(stream: MediaStream, ws: WebSocket): void {
    const AudioCtx = globalThis.AudioContext || (globalThis.window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx({ sampleRate: 16000 })
    const src = ctx.createMediaStreamSource(stream)
    const proc = ctx.createScriptProcessor(4096, 1, 1)
    proc.onaudioprocess = (ev) => {
      if (ws.readyState !== WebSocket.OPEN) return
      const input = ev.inputBuffer.getChannelData(0)
      ws.send(float32ToPcm16(input))
    }
    src.connect(proc)
    proc.connect(ctx.destination)
    this.audioCtx = ctx
    this.processor = proc
  }

  private stopCaptureTracks(): void {
    try {
      this.processor?.disconnect()
      this.audioCtx?.close()
    } catch {
      // ignore
    }
    this.processor = null
    this.audioCtx = null
    this.mediaStream?.getTracks().forEach((t) => t.stop())
    this.mediaStream = null
  }

  private flushSegmentToQueue(shouldPlay: boolean): void {
    if (this.segmentChunks.length === 0) return
    const total = this.segmentChunks.reduce((sum, c) => sum + c.byteLength, 0)
    const merged = new Uint8Array(total)
    let offset = 0
    for (const c of this.segmentChunks) {
      merged.set(c, offset)
      offset += c.byteLength
    }
    this.segmentChunks = []
    if (!shouldPlay || total === 0) return

    const blob =
      this.currentSegmentCodec === 'audio/pcm'
        ? pcm24kToWavBlob(merged, this.currentSegmentSampleRate)
        : new Blob([merged], { type: this.currentSegmentCodec })
    this.audioQueue.push(blob)
    void this.playNextInQueue()
  }

  private async playNextInQueue(): Promise<void> {
    if (this.isPlayingAudio || this.playbackPaused) return
    const next = this.audioQueue.shift()
    if (!next) {
      if (this.ttsFinished) {
        this.callbacks?.onSpeakingTextChange?.(null)
        this.callbacks?.onStateChange('idle', '播报完成')
      }
      return
    }
    this.isPlayingAudio = true
    const url = URL.createObjectURL(next)
    const audio = new Audio(url)
    audio.playbackRate = this.settingsGetter().speechRate
    const sinkId = this.settingsGetter().outputDeviceId
    const sinkAudio = audio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }
    if (sinkId && sinkId !== 'default' && typeof sinkAudio.setSinkId === 'function') {
      try {
        await sinkAudio.setSinkId(sinkId)
      } catch {
        // ignore unsupported sinkId
      }
    }
    this.currentAudio = audio
    audio.onended = () => {
      URL.revokeObjectURL(url)
      this.currentAudio = null
      this.isPlayingAudio = false
      void this.playNextInQueue()
    }
    audio.onerror = () => {
      URL.revokeObjectURL(url)
      this.currentAudio = null
      this.isPlayingAudio = false
      this.callbacks?.onError('音频片段播放失败，请检查播放设备。')
      void this.playNextInQueue()
    }
    try {
      await audio.play()
    } catch {
      URL.revokeObjectURL(url)
      this.currentAudio = null
      this.isPlayingAudio = false
      this.callbacks?.onError('浏览器阻止了自动播放，请点击界面后重试播报。')
    }
  }

  async stopListening(): Promise<void> {
    this.stopCaptureTracks()
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.activeTurnId) {
      this.ws.send(JSON.stringify({ type: 'end_utterance', turnId: this.activeTurnId }))
      this.callbacks?.onStateChange('thinking', '录音已结束，正在识别与生成回复...')
    }
  }

  async interrupt(): Promise<void> {
    this.stopCaptureTracks()
    this.stopPlayback()
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.activeTurnId) {
      this.ws.send(JSON.stringify({ type: 'barge_in', turnId: this.activeTurnId, reason: 'user_interrupt' }))
    }
  }

  async speakText(text: string, callbacks?: Partial<VoiceTurnCallbacks>): Promise<void> {
    // 单条消息朗读复用浏览器原生合成作为轻量本地通道
    const fallback = new BrowserSpeechEngine(this.settingsGetter)
    await fallback.speakText(text, callbacks)
  }

  pausePlayback(): void {
    this.playbackPaused = true
    if (this.currentAudio && !this.currentAudio.paused) {
      this.currentAudio.pause()
    }
    this.callbacks?.onStateChange('paused', '语音播报已暂停')
  }

  resumePlayback(): void {
    this.playbackPaused = false
    if (this.currentAudio && this.currentAudio.paused) {
      void this.currentAudio.play()
      this.callbacks?.onStateChange('speaking', '继续播报中...')
    } else {
      void this.playNextInQueue()
    }
  }

  stopPlayback(): void {
    this.audioQueue = []
    this.segmentChunks = []
    this.playbackPaused = false
    this.isPlayingAudio = false
    if (this.currentAudio) {
      try {
        this.currentAudio.pause()
      } catch {
        // ignore
      }
      this.currentAudio = null
    }
  }

  dispose(): void {
    this.stopCaptureTracks()
    this.stopPlayback()
    try {
      this.ws?.close()
    } catch {
      // ignore
    }
    this.ws = null
  }
}
