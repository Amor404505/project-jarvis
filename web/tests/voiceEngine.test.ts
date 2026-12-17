import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_VOICE_SETTINGS,
  float32ToPcm16,
  formatMicPermissionError,
  pcm24kToWavBlob,
  resolveEffectiveEngineMode,
} from '../src/voice/voiceEngine.ts'

test('resolveEffectiveEngineMode prefers ws-server when real backend ASR is configured', () => {
  const mode = resolveEffectiveEngineMode(
    'auto',
    {
      voice_enabled: true,
      default_asr: 'faster-whisper',
      default_tts: 'edge-tts',
      asr_providers: [],
      tts_providers: [],
    },
    true,
    true,
  )
  assert.equal(mode, 'ws-server')
})

test('resolveEffectiveEngineMode falls back to browser-native when backend ASR is mock', () => {
  const mode = resolveEffectiveEngineMode(
    'auto',
    {
      voice_enabled: true,
      default_asr: 'mock',
      default_tts: 'mock',
      asr_providers: [],
      tts_providers: [],
    },
    true,
    true,
  )
  assert.equal(mode, 'browser-native')
})

test('float32ToPcm16 and pcm24kToWavBlob generate valid PCM and WAV headers', async () => {
  const pcmBuf = float32ToPcm16(new Float32Array([-1, 0, 1]))
  const view = new DataView(pcmBuf)
  assert.equal(view.getInt16(0, true), -32768)
  assert.equal(view.getInt16(2, true), 0)
  assert.equal(view.getInt16(4, true), 32767)

  const wav = pcm24kToWavBlob(new Uint8Array([1, 2, 3, 4]), 24000)
  const arr = new Uint8Array(await wav.arrayBuffer())
  assert.equal(arr.byteLength, 48)
  assert.equal(String.fromCharCode(arr[0], arr[1], arr[2], arr[3]), 'RIFF')
  assert.equal(String.fromCharCode(arr[8], arr[9], arr[10], arr[11]), 'WAVE')
})

test('formatMicPermissionError returns clear Chinese diagnostic messages', () => {
  const denied = Object.assign(new Error('denied'), { name: 'NotAllowedError' })
  assert.match(formatMicPermissionError(denied), /权限被拒绝/)
  const missing = Object.assign(new Error('missing'), { name: 'NotFoundError' })
  assert.match(formatMicPermissionError(missing), /未检测到/)
  assert.equal(DEFAULT_VOICE_SETTINGS.continuousMode, true)
})
