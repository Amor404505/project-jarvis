import type { PluginView } from '../types'

/**
 * Determine whether a plugin can be uninstalled in the UI.
 * Built-in modules are protected against deletion and can only be toggled.
 */
export function canUninstallPlugin(plugin: PluginView, isAdmin: boolean): boolean {
  return isAdmin && !plugin.builtin
}

/**
 * Merge an updated or newly registered plugin view into the existing list by pluginKey.
 */
export function mergePluginUpdate(list: PluginView[], updated: PluginView): PluginView[] {
  const idx = list.findIndex((item) => item.pluginKey === updated.pluginKey)
  if (idx === -1) {
    return [...list, updated]
  }
  return list.map((item, i) => (i === idx ? updated : item))
}

/**
 * Remove an uninstalled plugin from the list by pluginKey.
 */
export function removePluginByKey(list: PluginView[], pluginKey: string): PluginView[] {
  return list.filter((item) => item.pluginKey !== pluginKey)
}

/**
 * Parse and validate plugin configuration JSON (must represent a plain JSON object).
 */
export function parsePluginConfigJson(
  raw: string,
): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: true, value: {} }
  }
  try {
    const parsed: unknown = JSON.parse(trimmed)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { ok: false, error: '插件配置必须是 JSON 对象（例如 {"city":"Xi\'an"}）' }
    }
    return { ok: true, value: parsed as Record<string, unknown> }
  } catch {
    return { ok: false, error: '插件配置 JSON 格式无效，请检查引号与括号' }
  }
}

/**
 * Compute consistent summary counts from the plugin list rendered in the frontend.
 */
export function summarizePlugins(list: PluginView[]): {
  total: number
  enabled: number
  disabled: number
  builtin: number
  custom: number
} {
  let enabled = 0
  let builtin = 0
  for (const item of list) {
    if (item.enabled) enabled += 1
    if (item.builtin) builtin += 1
  }
  return {
    total: list.length,
    enabled,
    disabled: list.length - enabled,
    builtin,
    custom: list.length - builtin,
  }
}
