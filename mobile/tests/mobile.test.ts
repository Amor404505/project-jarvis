import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyAppLifecycleTransition,
  computeReconnectDelayMs,
  detectMobilePlatform,
  resolveLayoutMode,
} from '../src/platform/lifecycle.ts'
import { JarvisMobileClient } from '../src/services/jarvisClient.ts'

test('responsive phone vs tablet layout and platform detection', () => {
  assert.equal(resolveLayoutMode(390), 'phone')
  assert.equal(resolveLayoutMode(768), 'tablet')
  assert.equal(resolveLayoutMode(1280), 'tablet')
  assert.equal(detectMobilePlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), 'ios')
  assert.equal(detectMobilePlatform('Mozilla/5.0 (Linux; Android 14)'), 'android')
})

test('iOS background lifecycle pauses continuous voice capture', () => {
  const paused = applyAppLifecycleTransition(
    {
      platform: 'ios',
      layoutMode: 'phone',
      inBackground: false,
      voiceListeningActive: true,
      pausedBySystem: false,
      reconnectAttempt: 0,
      lastStatusMessage: 'active',
    },
    true
  )
  assert.equal(paused.inBackground, true)
  assert.equal(paused.voiceListeningActive, false)
  assert.equal(paused.pausedBySystem, true)

  const resumed = applyAppLifecycleTransition(paused, false)
  assert.equal(resumed.inBackground, false)
  assert.equal(resumed.pausedBySystem, false)
})

test('mobile client refreshes token automatically on 401 and bounds reconnect backoff', async () => {
  assert.equal(computeReconnectDelayMs(0), 1000)
  assert.equal(computeReconnectDelayMs(10), 30000)

  let callCount = 0
  const client = new JarvisMobileClient({
    baseUrl: 'http://192.168.1.10:8080',
    deviceId: 'ios-15-pro',
    platform: 'IOS',
    session: {
      token: 'expired-jwt',
      refreshToken: 'refresh-1',
      sessionId: 12,
      user: { id: 1, username: 'alice', displayName: 'Alice', role: 'ADMIN' },
    },
    fetchImpl: async (url) => {
      callCount++
      if (url.endsWith('/api/smart-home/overview') && callCount === 1) {
        return { ok: false, status: 401, json: async () => ({}), text: async () => '' }
      }
      if (url.endsWith('/api/auth/refresh')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            token: 'fresh-jwt',
            refreshToken: 'refresh-2',
            sessionId: 12,
            user: { id: 1, username: 'alice', displayName: 'Alice', role: 'ADMIN' },
          }),
          text: async () => '',
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ devices: [{ deviceKey: 'living_light' }], scenes: [] }),
        text: async () => '',
      }
    },
  })

  const data = await client.request<{ devices: Array<{ deviceKey: string }> }>('/api/smart-home/overview')
  assert.equal(data.devices[0].deviceKey, 'living_light')
  assert.equal(client.getSession()?.token, 'fresh-jwt')
  assert.equal(client.getSession()?.refreshToken, 'refresh-2')
})
