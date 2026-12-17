import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import {
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  Settings2,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { api } from '../api'
import type { VoiceBackendStatus, VoiceEngineMode, VoiceState, VoiceSettings } from '../voice/types'
import {
  BrowserSpeechEngine,
  WsVoiceEngine,
  emitJarvisUiState,
  loadVoiceSettings,
  resolveEffectiveEngineMode,
  saveVoiceSettings,
} from '../voice/voiceEngine'

interface VoiceControlBarProps {
  activeConvId: number | null
  selectedProvider?: string
  selectedModel?: string
  streaming: boolean
  speakRef: MutableRefObject<((text: string) => void) | null>
  onSubmitVoiceText: (text: string) => Promise<string | null>
  onWsTranscriptUser: (text: string, turnId: string) => void
  onWsAssistantToken: (text: string, turnId: string) => void
  onWsConversationAssigned: (convId: number) => void
  onWsDone: (data: Record<string, unknown>) => Promise<void>
}

interface MediaDeviceOption {
  deviceId: string
  label: string
}

export function VoiceControlBar({
  activeConvId,
  selectedProvider,
  selectedModel,
  streaming,
  speakRef,
  onSubmitVoiceText,
  onWsTranscriptUser,
  onWsAssistantToken,
  onWsConversationAssigned,
  onWsDone,
}: VoiceControlBarProps) {
  const [settings, setSettings] = useState<VoiceSettings>(() => loadVoiceSettings())
  const [voiceState, setVoiceState] = useState<VoiceState>('idle')
  const [statusNote, setStatusNote] = useState<string>('语音就绪')
  const [partialText, setPartialText] = useState<string>('')
  const [speakingText, setSpeakingText] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [backendStatus, setBackendStatus] = useState<VoiceBackendStatus | null>(null)
  const [micDevices, setMicDevices] = useState<MediaDeviceOption[]>([])
  const [speakerDevices, setSpeakerDevices] = useState<MediaDeviceOption[]>([])

  const settingsRef = useRef<VoiceSettings>(settings)
  settingsRef.current = settings

  const continuousRef = useRef<boolean>(settings.continuousMode)
  continuousRef.current = settings.continuousMode

  const manualStopRef = useRef<boolean>(false)

  const browserEngineRef = useRef<BrowserSpeechEngine | null>(null)
  const wsEngineRef = useRef<WsVoiceEngine | null>(null)
  const activeEngineRef = useRef<BrowserSpeechEngine | WsVoiceEngine | null>(null)

  if (!browserEngineRef.current) {
    browserEngineRef.current = new BrowserSpeechEngine(() => settingsRef.current)
  }
  if (!wsEngineRef.current) {
    wsEngineRef.current = new WsVoiceEngine(() => settingsRef.current, () => api.createWsTicket())
  }

  const refreshAudioDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      setMicDevices(
        devices
          .filter((d) => d.kind === 'audioinput')
          .map((d, i) => ({ deviceId: d.deviceId || `mic-${i}`, label: d.label || `麦克风 ${i + 1}` })),
      )
      setSpeakerDevices(
        devices
          .filter((d) => d.kind === 'audiooutput')
          .map((d, i) => ({ deviceId: d.deviceId || `spk-${i}`, label: d.label || `扬声器 ${i + 1}` })),
      )
    } catch {
      // ignore enumeration errors
    }
  }, [])

  useEffect(() => {
    api
      .voiceStatus()
      .then((res) => setBackendStatus(res))
      .catch(() => {})
    void refreshAudioDevices()
    return () => {
      browserEngineRef.current?.dispose()
      wsEngineRef.current?.dispose()
    }
  }, [refreshAudioDevices])

  // 监听桌面客户端全局快捷键触发的语音切换事件
  useEffect(() => {
    const onDesktopToggle = () => {
      if (voiceState === 'listening') {
        void handleStopListening()
      } else if (voiceState === 'speaking' || voiceState === 'paused') {
        void handleInterrupt()
      } else {
        void handleStartListening()
      }
    }
    window.addEventListener('jarvis-voice-toggle', onDesktopToggle)
    return () => window.removeEventListener('jarvis-voice-toggle', onDesktopToggle)
  })

  function updateSettings(patch: Partial<VoiceSettings>) {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      saveVoiceSettings(next)
      return next
    })
  }

  function updateVoiceState(next: VoiceState, note?: string) {
    setVoiceState(next)
    if (note) setStatusNote(note)
    emitJarvisUiState(next, note)
  }

  function pickEngine(modeOverride?: VoiceEngineMode) {
    const browserEng = browserEngineRef.current!
    const wsEng = wsEngineRef.current!
    const effective = resolveEffectiveEngineMode(
      modeOverride ?? settingsRef.current.engineMode,
      backendStatus,
      browserEng.isSupported(),
      wsEng.isSupported(),
    )
    return effective === 'ws-server' ? wsEng : browserEng
  }

  const speakWithActiveEngine = useCallback(async (text: string) => {
    const clean = text.trim()
    if (!clean) return
    setErrorMsg(null)
    const eng = activeEngineRef.current ?? browserEngineRef.current!
    await eng.speakText(clean, {
      onStateChange: (st, detail) => updateVoiceState(st, detail),
      onSpeakingTextChange: (t) => setSpeakingText(t),
      onError: (msg) => setErrorMsg(msg),
    })
  }, [])

  useEffect(() => {
    speakRef.current = (text: string) => {
      void speakWithActiveEngine(text)
    }
    return () => {
      speakRef.current = null
    }
  }, [speakRef, speakWithActiveEngine])

  const handleStartListening = useCallback(async () => {
    if (streaming) {
      setErrorMsg('当前回复正在生成中，请先等待完成或打断后再说话。')
      return
    }
    setErrorMsg(null)
    setPartialText('')
    manualStopRef.current = false

    // 若 AI 正在播报，立即打断（支持用户插话）
    if (voiceState === 'speaking' || voiceState === 'paused') {
      await activeEngineRef.current?.interrupt()
    }

    const engine = pickEngine()
    activeEngineRef.current = engine

    await engine.startListening(
      {
        conversationId: activeConvId,
        provider: selectedProvider,
        model: selectedModel,
        continuousMode: settingsRef.current.continuousMode,
        replyOutputMode: settingsRef.current.replyOutputMode,
      },
      {
        onStateChange: (st, detail) => updateVoiceState(st, detail),
        onPartialTranscript: (txt) => setPartialText(txt),
        onFinalTranscript: async (txt, turnId) => {
          setPartialText('')
          if (engine.mode === 'ws-server') {
            onWsTranscriptUser(txt, turnId)
            return
          }
          updateVoiceState('thinking', '识别完成，正在等待 JARVIS 回复...')
          const reply = await onSubmitVoiceText(txt)
          if (reply && settingsRef.current.replyOutputMode === 'voice_and_text' && !manualStopRef.current) {
            await speakWithActiveEngine(reply)
          } else {
            updateVoiceState('idle', '文字回复完成')
          }
          if (continuousRef.current && !manualStopRef.current) {
            setTimeout(() => {
              if (!manualStopRef.current) {
                void handleStartListening()
              }
            }, 350)
          }
        },
        onAssistantToken: (chunk, turnId) => {
          onWsAssistantToken(chunk, turnId)
        },
        onConversationAssigned: (convId) => {
          onWsConversationAssigned(convId)
        },
        onSpeakingTextChange: (txt) => setSpeakingText(txt),
        onDone: async (data) => {
          await onWsDone(data)
          if (continuousRef.current && !manualStopRef.current && settingsRef.current.replyOutputMode === 'text_only') {
            setTimeout(() => {
              if (!manualStopRef.current) {
                void handleStartListening()
              }
            }, 350)
          }
        },
        onError: (msg) => {
          setErrorMsg(msg)
        },
      },
    )
    void refreshAudioDevices()
  }, [
    activeConvId,
    onSubmitVoiceText,
    onWsAssistantToken,
    onWsConversationAssigned,
    onWsDone,
    onWsTranscriptUser,
    refreshAudioDevices,
    selectedModel,
    selectedProvider,
    speakWithActiveEngine,
    streaming,
    voiceState,
  ])

  async function handleStopListening() {
    manualStopRef.current = true
    await activeEngineRef.current?.stopListening()
    if (voiceState === 'listening') {
      updateVoiceState('idle', '已停止录音')
    }
  }

  async function handleInterrupt() {
    manualStopRef.current = true
    await activeEngineRef.current?.interrupt()
    browserEngineRef.current?.stopPlayback()
    wsEngineRef.current?.stopPlayback()
    setSpeakingText(null)
    updateVoiceState('idle', '已打断播报')
  }

  const effectiveMode = resolveEffectiveEngineMode(
    settings.engineMode,
    backendStatus,
    browserEngineRef.current.isSupported(),
    wsEngineRef.current.isSupported(),
  )

  const stateBadgeClass =
    voiceState === 'listening'
      ? 'voice-pill listening'
      : voiceState === 'speaking'
        ? 'voice-pill speaking'
        : voiceState === 'thinking'
          ? 'voice-pill thinking'
          : voiceState === 'error'
            ? 'voice-pill error'
            : 'voice-pill'

  return (
    <div className="voice-bar-wrap">
      <div className="voice-bar-main">
        <div className="voice-bar-left">
          {voiceState === 'listening' ? (
            <button
              type="button"
              className="voice-mic-btn recording"
              onClick={() => void handleStopListening()}
              title="停止录音并发送识别结果"
            >
              <MicOff size={15} />
              <span>停止录音</span>
            </button>
          ) : (
            <button
              type="button"
              className="voice-mic-btn"
              disabled={streaming}
              onClick={() => void handleStartListening()}
              title="开始语音输入（AI 播报中点击可直接插话打断）"
            >
              <Mic size={15} />
              <span>{voiceState === 'speaking' ? '插话打断' : '语音输入'}</span>
            </button>
          )}

          {(voiceState === 'speaking' || voiceState === 'paused') && (
            <div className="voice-playback-ctrls">
              {voiceState === 'speaking' ? (
                <button
                  type="button"
                  className="btn-xs"
                  onClick={() => activeEngineRef.current?.pausePlayback()}
                  title="暂停播报"
                >
                  <Pause size={12} /> 暂停
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-xs"
                  onClick={() => activeEngineRef.current?.resumePlayback()}
                  title="继续播报"
                >
                  <Play size={12} /> 继续
                </button>
              )}
              <button
                type="button"
                className="btn-xs"
                onClick={() => void handleInterrupt()}
                title="停止播报"
              >
                <Square size={11} /> 停止
              </button>
            </div>
          )}

          <span className={stateBadgeClass}>
            <Radio size={12} />
            <span>{statusNote}</span>
          </span>
        </div>

        <div className="voice-bar-right">
          <button
            type="button"
            className={`btn-xs ${settings.continuousMode ? 'btn-accent' : ''}`}
            onClick={() => updateSettings({ continuousMode: !settings.continuousMode })}
            title="开启后 AI 播报完成自动进入下一轮聆听"
          >
            连续对话：{settings.continuousMode ? '开' : '关'}
          </button>

          <button
            type="button"
            className={`btn-xs ${settings.replyOutputMode === 'voice_and_text' ? 'btn-accent' : ''}`}
            onClick={() =>
              updateSettings({
                replyOutputMode:
                  settings.replyOutputMode === 'voice_and_text' ? 'text_only' : 'voice_and_text',
              })
            }
            title="切换语音播报或仅文字回复"
          >
            {settings.replyOutputMode === 'voice_and_text' ? (
              <>
                <Volume2 size={12} /> 语音+文字
              </>
            ) : (
              <>
                <VolumeX size={12} /> 仅文字回复
              </>
            )}
          </button>

          <button
            type="button"
            className={`btn-xs ${showSettings ? 'btn-accent' : ''}`}
            onClick={() => setShowSettings((v) => !v)}
            title="语音引擎与麦克风/扬声器设置"
          >
            <Settings2 size={12} /> 语音设置
          </button>
        </div>
      </div>

      {partialText && (
        <div className="voice-live-transcript">
          <strong>实时识别：</strong>
          <span>{partialText}</span>
        </div>
      )}

      {speakingText && (
        <div className="voice-live-transcript speaking">
          <strong>正在播报：</strong>
          <span>{speakingText.length > 90 ? `${speakingText.slice(0, 90)}...` : speakingText}</span>
        </div>
      )}

      {errorMsg && (
        <div className="voice-error-inline">
          <span>{errorMsg}</span>
          <button type="button" className="btn-xs" onClick={() => setErrorMsg(null)}>
            关闭
          </button>
        </div>
      )}

      {showSettings && (
        <div className="voice-settings-drawer">
          <div className="voice-settings-grid">
            <label className="field" style={{ marginBottom: 0 }}>
              <span>语音引擎路由（当前生效：{effectiveMode === 'ws-server' ? '后端语音 WS' : '浏览器原生'}）</span>
              <select
                value={settings.engineMode}
                onChange={(e) => updateSettings({ engineMode: e.target.value as VoiceEngineMode })}
              >
                <option value="auto">自动选择（有真实 ASR 用后端 WS，否则用浏览器原生）</option>
                <option value="browser-native">浏览器原生 Web Speech（免模型即用）</option>
                <option value="ws-server">后端全双工 WS 网关（faster-whisper / edge-tts）</option>
              </select>
            </label>

            <label className="field" style={{ marginBottom: 0 }}>
              <span>麦克风输入设备</span>
              <select
                value={settings.inputDeviceId}
                onChange={(e) => updateSettings({ inputDeviceId: e.target.value })}
              >
                <option value="default">系统默认麦克风</option>
                {micDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field" style={{ marginBottom: 0 }}>
              <span>音频输出设备</span>
              <select
                value={settings.outputDeviceId}
                onChange={(e) => updateSettings({ outputDeviceId: e.target.value })}
              >
                <option value="default">系统默认扬声器</option>
                {speakerDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field" style={{ marginBottom: 0 }}>
              <span>播报语速：{settings.speechRate.toFixed(1)}x</span>
              <input
                type="range"
                min={0.7}
                max={1.5}
                step={0.1}
                value={settings.speechRate}
                onChange={(e) => updateSettings({ speechRate: Number(e.target.value) })}
              />
            </label>
          </div>

          <div className="voice-privacy-row">
            <ShieldCheck size={14} color="#10b981" />
            <span>
              后端默认 ASR：<code>{backendStatus?.default_asr ?? '检测中'}</code> · 默认 TTS：
              <code>{backendStatus?.default_tts ?? '检测中'}</code> ·{' '}
              {backendStatus?.privacy_policy ?? '录音仅在当前会话内存中实时转写，默认不保存至磁盘。'}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
