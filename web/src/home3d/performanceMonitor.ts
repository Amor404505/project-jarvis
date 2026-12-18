import type * as THREE from 'three'
import type { Home3DPerfSnapshot, QualityTier, ResolvedTheme } from './unifiedHouseSchema.ts'

/**
 * Home 3D 实时渲染遥测采集器：
 * 采集实际运行帧率（avgFps / p5Fps / maxFrameMs）、DrawCalls、Triangles、GPU 资源计数与 JS 堆内存。
 */
export class Home3DPerformanceMonitor {
  private readonly frameTimesMs: number[] = []
  private readonly maxWindow = 120
  private raycastSkippedDuringDrag = 0
  private shadowBakesCount = 0
  private lastBakeMs = 0

  recordFrame(dtMs: number) {
    if (dtMs <= 0 || dtMs > 500) return
    this.frameTimesMs.push(dtMs)
    if (this.frameTimesMs.length > this.maxWindow) {
      this.frameTimesMs.shift()
    }
  }

  recordRaycastSkipped() {
    this.raycastSkippedDuringDrag += 1
  }

  recordShadowBake(durationMs: number) {
    this.shadowBakesCount += 1
    this.lastBakeMs = Math.round(durationMs * 100) / 100
  }

  resetWindow() {
    this.frameTimesMs.length = 0
  }

  getSnapshot(
    renderer: THREE.WebGLRenderer,
    qualityTier: QualityTier,
    resolvedTheme: ResolvedTheme,
    isInteracting: boolean,
    isSleeping: boolean,
  ): Home3DPerfSnapshot {
    const samples = this.frameTimesMs
    let avgFps = 60
    let p5Fps = 60
    let maxFrameMs = 16.7

    if (samples.length > 0) {
      const total = samples.reduce((s, v) => s + v, 0)
      const avgMs = total / samples.length
      avgFps = Math.min(120, Math.round((1000 / Math.max(1, avgMs)) * 10) / 10)
      const sorted = [...samples].sort((a, b) => b - a)
      const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.05))
      const worstMs = sorted[p95Idx]
      p5Fps = Math.min(120, Math.round((1000 / Math.max(1, worstMs)) * 10) / 10)
      maxFrameMs = Math.round(sorted[0] * 10) / 10
    }

    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
    const usedJsHeapMb = mem ? Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null

    return {
      avgFps,
      p5Fps,
      maxFrameMs,
      sampleCount: samples.length,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      usedJsHeapMb,
      qualityTier,
      resolvedTheme,
      isInteracting,
      isSleeping,
      raycastSkippedDuringDrag: this.raycastSkippedDuringDrag,
      shadowBakesCount: this.shadowBakesCount,
      lastBakeMs: this.lastBakeMs,
    }
  }
}
