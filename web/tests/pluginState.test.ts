import assert from 'node:assert/strict'
import test from 'node:test'
import type { PluginView } from '../src/types.ts'
import {
  canUninstallPlugin,
  mergePluginUpdate,
  parsePluginConfigJson,
  removePluginByKey,
  summarizePlugins,
} from '../src/utils/pluginState.ts'

const builtinPlugin: PluginView = {
  id: 1,
  familyId: 1,
  pluginKey: 'smart-home',
  displayName: '智能家居中枢',
  category: 'IOT',
  version: '1.0.0',
  description: '内置智能家居控制',
  enabled: true,
  builtin: true,
  permissions: ['IOT_READ'],
  tools: ['control_smart_home_device'],
  config: {},
  updatedAt: '2026-12-17T00:00:00Z',
}

const customPlugin: PluginView = {
  id: 2,
  familyId: 1,
  pluginKey: 'home-weather-radar',
  displayName: '家庭气象雷达',
  category: 'SENSOR',
  version: '1.0.0',
  description: '天气插件',
  enabled: false,
  builtin: false,
  permissions: ['WEATHER_READ'],
  tools: ['get_weather'],
  config: { city: "Xi'an" },
  updatedAt: '2026-12-17T00:00:00Z',
}

test('canUninstallPlugin blocks builtin plugins and non-admin users', () => {
  assert.equal(canUninstallPlugin(builtinPlugin, true), false)
  assert.equal(canUninstallPlugin(customPlugin, false), false)
  assert.equal(canUninstallPlugin(customPlugin, true), true)
})

test('mergePluginUpdate and removePluginByKey keep plugin state synchronized', () => {
  const initial = [builtinPlugin]
  const registered = mergePluginUpdate(initial, customPlugin)
  assert.equal(registered.length, 2)

  const toggled = mergePluginUpdate(registered, { ...customPlugin, enabled: true, config: { city: 'Beijing' } })
  assert.equal(toggled.length, 2)
  assert.equal(toggled[1].enabled, true)
  assert.deepEqual(toggled[1].config, { city: 'Beijing' })

  const afterRemove = removePluginByKey(toggled, 'home-weather-radar')
  assert.equal(afterRemove.length, 1)
  assert.equal(afterRemove[0].pluginKey, 'smart-home')
})

test('summarizePlugins reports accurate enabled/builtin/custom counts', () => {
  const summary = summarizePlugins([builtinPlugin, customPlugin])
  assert.deepEqual(summary, {
    total: 2,
    enabled: 1,
    disabled: 1,
    builtin: 1,
    custom: 1,
  })
})

test('parsePluginConfigJson accepts empty or plain object and rejects invalid JSON or arrays', () => {
  assert.deepEqual(parsePluginConfigJson('   '), { ok: true, value: {} })
  assert.deepEqual(parsePluginConfigJson('{"city":"Beijing","interval":15}'), {
    ok: true,
    value: { city: 'Beijing', interval: 15 },
  })
  assert.equal(parsePluginConfigJson('[1, 2, 3]').ok, false)
  assert.equal(parsePluginConfigJson('null').ok, false)
  assert.equal(parsePluginConfigJson('{invalid').ok, false)
})
