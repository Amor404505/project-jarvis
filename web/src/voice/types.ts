export type VoiceEngineMode = 'auto' | 'ws-server' | 'browser-native'

export type VoiceState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'paused'
  | 'error'

export type ReplyOutputMode = 'voice_and_text' | 'text_only'

export interface VoiceSettings {
  engineMode: VoiceEngineMode
  continuousMode: boolean
  replyOutputMode: ReplyOutputMode
  inputDeviceId: string
  outputDeviceId: string
  speechRate: number
  asrProvider: string
  ttsProvider: string
}

export interface VoiceProviderStatusItem {
  name: string
  configured: boolean
  active_by_default?: boolean
  codec?: string
  sample_rate?: number
  voice_enabled?: boolean
}

export interface VoiceBackendStatus {
  voice_enabled: boolean
  default_asr: string
  default_tts: string
  asr_providers: VoiceProviderStatusItem[]
  tts_providers: VoiceProviderStatusItem[]
  privacy_policy?: string
}

export interface VoiceTurnCallbacks {
  onStateChange: (state: VoiceState, detail?: string) => void
  onPartialTranscript: (text: string) => void
  onFinalTranscript: (text: string, turnId: string) => void
  onAssistantToken: (text: string, turnId: string) => void
  onConversationAssigned: (conversationId: number, title?: string) => void
  onSpeakingTextChange?: (text: string | null) => void
  onDone: (data: Record<string, unknown>) => void
  onError: (message: string) => void
}

export interface VoiceTurnStartOptions {
  conversationId: number | null
  provider?: string
  model?: string
  continuousMode?: boolean
  replyOutputMode?: ReplyOutputMode
}

export interface VoiceEngineAdapter {
  readonly mode: Exclude<VoiceEngineMode, 'auto'>
  isSupported(): boolean
  startListening(options: VoiceTurnStartOptions, callbacks: VoiceTurnCallbacks): Promise<void>
  stopListening(): Promise<void>
  interrupt(): Promise<void>
  speakText(text: string, callbacks?: Partial<VoiceTurnCallbacks>): Promise<void>
  pausePlayback(): void
  resumePlayback(): void
  stopPlayback(): void
  dispose(): void
}
