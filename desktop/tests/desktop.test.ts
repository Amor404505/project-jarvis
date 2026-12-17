import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { DesktopConfigStore, DEFAULT_DESKTOP_CONFIG } from '../src/config'
import { ServerHealthMonitor } from '../src/healthMonitor'
import {
  DEFAULT_PET_SKIN,
  JarvisRuntimeState,
  mapJarvisStateToPetReaction,
  validatePetSkinManifest,
} from '../src/petState'
import { checkDesktopUpdate, compareSemver } from '../src/updater'

test('petState maps all 8 JARVIS states to natural non-anthropomorphic reactions', () => {
  const expected: Array<[JarvisRuntimeState, string]> = [
    ['idle', 'lying'],
    ['listening', 'sitting'],
    ['thinking', 'sitting'],
    ['speaking', 'sitting'],
    ['task_running', 'standing'],
    ['task_success', 'standing'],
    ['task_failed', 'sitting'],
    ['offline', 'lying'],
  ]
  for (const [state, posture] of expected) {
    const r = mapJarvisStateToPetReaction(state)
    assert.equal(r.jarvisState, state)
    assert.equal(r.posture, posture)
    assert.ok(r.moodLabel.length > 0)
  }
  const manual = mapJarvisStateToPetReaction('idle', 'standing')
  assert.equal(manual.posture, 'standing')
})

test('validatePetSkinManifest enforces realistic non-anthropomorphic rules', () => {
  assert.equal(DEFAULT_PET_SKIN.frameworkStatus, 'BASE_FRAMEWORK_DONE')
  assert.equal(validatePetSkinManifest(DEFAULT_PET_SKIN).valid, true)

  const invalid = validatePetSkinManifest({
    ...DEFAULT_PET_SKIN,
    clothesAllowed: true,
    realisticNonAnthropomorphic: false,
  })
  assert.equal(invalid.valid, false)
  assert.ok(invalid.errors.length >= 2)
})

test('DesktopConfigStore persists valid URLs and rejects invalid URL schemes', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-desk-'))
  const filePath = path.join(tmpDir, 'cfg.json')
  const store = new DesktopConfigStore(filePath)
  assert.equal(store.get().serverUrl, DEFAULT_DESKTOP_CONFIG.serverUrl)

  const updated = store.update({
    serverUrl: 'http://192.168.1.88:5173/',
    petVisible: false,
    petPosition: { x: 100, y: 200 },
  })
  assert.equal(updated.serverUrl, 'http://192.168.1.88:5173')
  assert.equal(updated.petVisible, false)

  const badUrl = store.update({ serverUrl: 'javascript:alert(1)' })
  assert.equal(badUrl.serverUrl, 'http://192.168.1.88:5173')

  const reloaded = new DesktopConfigStore(filePath)
  assert.equal(reloaded.get().petPosition?.x, 100)
})

test('ServerHealthMonitor detects disconnect and automatic recovery transitions', async () => {
  let onlineFlag = true
  const transitions: boolean[] = []
  const monitor = new ServerHealthMonitor(
    () => 'http://127.0.0.1:8080/api/health',
    (snap) => transitions.push(snap.online),
    async () => ({ ok: onlineFlag, status: onlineFlag ? 200 : 503 }),
  )

  await monitor.checkOnce()
  await monitor.checkOnce() // same state -> no duplicate transition
  onlineFlag = false
  await monitor.checkOnce()
  onlineFlag = true
  await monitor.checkOnce()

  assert.deepEqual(transitions, [true, false, true])
})

test('updater compares semver and checks manifest cleanly', async () => {
  assert.equal(compareSemver('0.3.1', '0.3.0'), 1)
  assert.equal(compareSemver('0.3.0', '0.3.0'), 0)
  assert.equal(compareSemver('0.2.9', '0.3.0'), -1)

  const res = await checkDesktopUpdate('0.3.0', 'http://127.0.0.1:8080/api/system/version', (async () => ({
    ok: true,
    status: 200,
    json: async () => ({ desktopLatestVersion: '0.4.0', releaseNotes: '新增语音优化' }),
  })) as unknown as typeof fetch)
  assert.equal(res.status, 'UPDATE_AVAILABLE')
  assert.equal(res.updateAvailable, true)
  assert.equal(res.latestVersion, '0.4.0')
})
