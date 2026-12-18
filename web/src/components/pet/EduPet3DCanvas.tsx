import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react'
import * as THREE from 'three'

export type PetReactionMode = 'IDLE' | 'CHASE_BALL' | 'HAPPY' | 'CELEBRATE' | 'EAT_TREAT' | 'SIT_LISTEN' | 'ENCOURAGE'

export interface EduPet3DHandle {
  throwBall: (tx?: number, tz?: number) => void
  petHead: () => void
  feedTreat: () => void
  trickJump: () => void
  setListening: (listening: boolean) => void
}

interface EduPet3DCanvasProps {
  speech?: string | null
  reactionPulse?: { seq: number; mode: PetReactionMode } | null
  onPuppyClicked?: () => void
  onBallThrown?: () => void
}

export const EduPet3DCanvas = forwardRef<EduPet3DHandle, EduPet3DCanvasProps>(
  function EduPet3DCanvas({ speech, reactionPulse, onPuppyClicked, onBallThrown }, ref) {
    const hostRef = useRef<HTMLDivElement | null>(null)
    const [webglError, setWebglError] = useState<string | null>(null)

    const actionsRef = useRef<{
      throwBall: (tx?: number, tz?: number) => void
      triggerMode: (mode: PetReactionMode) => void
      setListening: (listening: boolean) => void
    } | null>(null)

    useImperativeHandle(ref, () => ({
      throwBall: (tx?: number, tz?: number) => actionsRef.current?.throwBall(tx, tz),
      petHead: () => actionsRef.current?.triggerMode('HAPPY'),
      feedTreat: () => actionsRef.current?.triggerMode('EAT_TREAT'),
      trickJump: () => actionsRef.current?.triggerMode('CELEBRATE'),
      setListening: (listening: boolean) => actionsRef.current?.setListening(listening),
    }))

    useEffect(() => {
      if (!reactionPulse) return
      if (reactionPulse.mode === 'CHASE_BALL') {
        actionsRef.current?.throwBall()
      } else {
        actionsRef.current?.triggerMode(reactionPulse.mode)
      }
    }, [reactionPulse])

    useEffect(() => {
      const host = hostRef.current
      if (!host) return

      let renderer: THREE.WebGLRenderer
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
      } catch (err) {
        setWebglError(err instanceof Error ? err.message : '当前浏览器不支持 WebGL 3D 渲染')
        return
      }

      const width = Math.max(260, host.clientWidth || 360)
      const height = Math.max(220, host.clientHeight || 260)
      renderer.setSize(width, height)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
      host.innerHTML = ''
      host.appendChild(renderer.domElement)

      const scene = new THREE.Scene()
      scene.background = new THREE.Color('#0f1f2e')

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 40)
      camera.position.set(0, 2.3, 4.35)
      camera.lookAt(0, 0.45, 0)

      // 照明
      const hemi = new THREE.HemisphereLight('#e0f2fe', '#334155', 1.15)
      scene.add(hemi)
      const sun = new THREE.DirectionalLight('#fff7ed', 1.5)
      sun.position.set(3.2, 5.2, 3.6)
      sun.castShadow = true
      sun.shadow.mapSize.set(1024, 1024)
      scene.add(sun)

      // 草坪与木纹边框舞台
      const outerDeck = new THREE.Mesh(
        new THREE.CylinderGeometry(2.45, 2.55, 0.14, 48),
        new THREE.MeshStandardMaterial({ color: '#7c5836', roughness: 0.75 }),
      )
      outerDeck.position.y = -0.07
      outerDeck.receiveShadow = true
      scene.add(outerDeck)

      const lawn = new THREE.Mesh(
        new THREE.CylinderGeometry(2.22, 2.22, 0.05, 48),
        new THREE.MeshStandardMaterial({ color: '#4d9b58', roughness: 0.9 }),
      )
      lawn.position.y = 0.02
      lawn.receiveShadow = true
      scene.add(lawn)

      // 食盆
      const bowl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.26, 0.1, 24),
        new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.35 }),
      )
      bowl.position.set(-1.35, 0.09, 0.85)
      bowl.castShadow = true
      bowl.receiveShadow = true
      scene.add(bowl)

      // 小饼干零食（喂食时显现）
      const treat = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.08, 0.1),
        new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.6 }),
      )
      treat.position.set(-1.35, 0.14, 0.85)
      treat.visible = false
      scene.add(treat)

      // 弹力球
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.17, 24, 24),
        new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.3, metalness: 0.05 }),
      )
      ball.position.set(1.15, 0.21, 0.72)
      ball.castShadow = true
      scene.add(ball)

      const ballStripe = new THREE.Mesh(
        new THREE.TorusGeometry(0.168, 0.022, 10, 28),
        new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.3 }),
      )
      ball.add(ballStripe)

      // 自然真实比例 3D 小狗（非拟人、无服饰）
      const puppyGroup = new THREE.Group()
      scene.add(puppyGroup)

      const coatMat = new THREE.MeshStandardMaterial({ color: '#d9984c', roughness: 0.72 })
      const creamMat = new THREE.MeshStandardMaterial({ color: '#f5e4ca', roughness: 0.78 })
      const earMat = new THREE.MeshStandardMaterial({ color: '#8a5425', roughness: 0.75 })
      const darkMat = new THREE.MeshStandardMaterial({ color: '#1e1b18', roughness: 0.25 })
      const tongueMat = new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.45 })

      const bodyPivot = new THREE.Group()
      bodyPivot.position.y = 0.48
      puppyGroup.add(bodyPivot)

      // 躯干
      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 20), coatMat)
      torso.scale.set(0.92, 0.86, 1.38)
      torso.castShadow = true
      bodyPivot.add(torso)

      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 18), creamMat)
      chest.position.set(0, -0.04, 0.26)
      chest.scale.set(0.9, 0.9, 0.9)
      bodyPivot.add(chest)

      // 头部组
      const headGroup = new THREE.Group()
      headGroup.position.set(0, 0.26, 0.4)
      bodyPivot.add(headGroup)

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 22), coatMat)
      head.castShadow = true
      headGroup.add(head)

      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 16), creamMat)
      muzzle.position.set(0, -0.06, 0.21)
      muzzle.scale.set(1.05, 0.82, 1.1)
      headGroup.add(muzzle)

      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 14), darkMat)
      nose.position.set(0, -0.01, 0.34)
      headGroup.add(nose)

      const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), tongueMat)
      tongue.position.set(0, -0.13, 0.27)
      tongue.scale.set(0.9, 1.2, 0.5)
      headGroup.add(tongue)

      // 双眼 + 高光
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 14), darkMat)
      eyeL.position.set(-0.095, 0.055, 0.215)
      const eyeR = eyeL.clone()
      eyeR.position.x = 0.095
      headGroup.add(eyeL, eyeR)

      const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
      const glintL = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), glintMat)
      glintL.position.set(-0.085, 0.068, 0.244)
      const glintR = glintL.clone()
      glintR.position.x = 0.105
      headGroup.add(glintL, glintR)

      // 双垂耳
      const earGeo = new THREE.SphereGeometry(0.1, 16, 16)
      const earL = new THREE.Mesh(earGeo, earMat)
      earL.scale.set(0.6, 1.35, 0.78)
      earL.position.set(-0.22, -0.02, -0.01)
      earL.rotation.z = 0.26
      earL.castShadow = true

      const earR = new THREE.Mesh(earGeo, earMat)
      earR.scale.set(0.6, 1.35, 0.78)
      earR.position.set(0.22, -0.02, -0.01)
      earR.rotation.z = -0.26
      earR.castShadow = true
      headGroup.add(earL, earR)

      // 尾巴
      const tailPivot = new THREE.Group()
      tailPivot.position.set(0, 0.08, -0.4)
      bodyPivot.add(tailPivot)
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.3, 12), coatMat)
      tail.position.set(0, 0.12, -0.06)
      tail.rotation.x = -0.65
      tail.castShadow = true
      tailPivot.add(tail)

      // 四肢
      const legGeo = new THREE.CylinderGeometry(0.058, 0.048, 0.36, 14)
      const legFL = new THREE.Mesh(legGeo, coatMat)
      legFL.position.set(-0.14, -0.24, 0.22)
      legFL.castShadow = true
      const legFR = legFL.clone()
      legFR.position.x = 0.14
      const legBL = legFL.clone()
      legBL.position.set(-0.14, -0.24, -0.22)
      const legBR = legFL.clone()
      legBR.position.set(0.14, -0.24, -0.22)
      bodyPivot.add(legFL, legFR, legBL, legBR)

      // 星星鼓励粒子
      const starsGroup = new THREE.Group()
      scene.add(starsGroup)
      const starGeo = new THREE.OctahedronGeometry(0.065, 0)
      const starMat = new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.7 })
      const starParticles: { mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number }[] = []

      function spawnStars(count: number, originX: number, originZ: number) {
        for (let i = 0; i < count; i++) {
          const m = new THREE.Mesh(starGeo, starMat)
          m.position.set(originX + (Math.random() - 0.5) * 0.4, 0.85 + Math.random() * 0.3, originZ + (Math.random() - 0.5) * 0.4)
          starsGroup.add(m)
          starParticles.push({
            mesh: m,
            vx: (Math.random() - 0.5) * 0.9,
            vy: 0.9 + Math.random() * 0.8,
            vz: (Math.random() - 0.5) * 0.9,
            life: 1.0,
          })
        }
      }

      // 交互状态机
      let mode: PetReactionMode = 'IDLE'
      let modeTimer = 0
      let listening = false
      let ballPhase: 'IDLE' | 'FLYING' | 'FETCHING' | 'RETURNING' = 'IDLE'
      let ballVel = new THREE.Vector3()
      let ballTarget = new THREE.Vector3(1.15, 0.21, 0.72)

      function setMode(next: PetReactionMode, duration = 2.6) {
        mode = next
        modeTimer = duration
        if (next === 'HAPPY' || next === 'CELEBRATE') {
          spawnStars(next === 'CELEBRATE' ? 9 : 5, puppyGroup.position.x, puppyGroup.position.z)
        }
        treat.visible = next === 'EAT_TREAT'
      }

      function throwBall(tx?: number, tz?: number) {
        const angle = Math.random() * Math.PI * 2
        const radius = 1.05 + Math.random() * 0.75
        const targetX = tx !== undefined ? THREE.MathUtils.clamp(tx, -1.75, 1.75) : Math.cos(angle) * radius
        const targetZ = tz !== undefined ? THREE.MathUtils.clamp(tz, -1.75, 1.75) : Math.sin(angle) * radius
        ballTarget.set(targetX, 0.21, targetZ)
        ball.position.set(puppyGroup.position.x, 0.55, puppyGroup.position.z)
        ballVel.set(
          (targetX - ball.position.x) * 1.65,
          2.9,
          (targetZ - ball.position.z) * 1.65,
        )
        ballPhase = 'FLYING'
        mode = 'CHASE_BALL'
        modeTimer = 8
        treat.visible = false
        onBallThrown?.()
      }

      actionsRef.current = {
        throwBall,
        triggerMode: (m: PetReactionMode) => {
          if (m === 'SIT_LISTEN') {
            listening = true
            setMode('SIT_LISTEN', 999)
          } else {
            listening = false
            setMode(m, m === 'CELEBRATE' ? 3.2 : 2.6)
          }
        },
        setListening: (flag: boolean) => {
          listening = flag
          if (flag && ballPhase === 'IDLE') {
            setMode('SIT_LISTEN', 999)
          } else if (!flag && mode === 'SIT_LISTEN') {
            mode = 'IDLE'
          }
        },
      }

      // Raycaster 点击草坪扔球 / 点击小狗摸摸头
      const raycaster = new THREE.Raycaster()
      const pointer = new THREE.Vector2()
      const handlePointerDown = (ev: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect()
        pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1
        pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(pointer, camera)

        const dogHits = raycaster.intersectObject(puppyGroup, true)
        if (dogHits.length > 0) {
          setMode('HAPPY', 2.4)
          onPuppyClicked?.()
          return
        }

        const lawnHits = raycaster.intersectObject(lawn, false)
        if (lawnHits.length > 0) {
          const pt = lawnHits[0].point
          throwBall(pt.x, pt.z)
        }
      }
      renderer.domElement.addEventListener('pointerdown', handlePointerDown)

      const resizeObserver = new ResizeObserver(() => {
        if (!host) return
        const w = Math.max(260, host.clientWidth)
        const h = Math.max(220, host.clientHeight)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        renderer.setSize(w, h)
      })
      resizeObserver.observe(host)

      let rafId = 0
      let prevTime = performance.now()
      let elapsed = 0

      const animate = (now: number) => {
        rafId = requestAnimationFrame(animate)
        const dt = Math.min(0.05, (now - prevTime) / 1000)
        prevTime = now
        elapsed += dt

        if (mode !== 'IDLE' && mode !== 'SIT_LISTEN' && mode !== 'CHASE_BALL') {
          modeTimer -= dt
          if (modeTimer <= 0) {
            treat.visible = false
            mode = listening ? 'SIT_LISTEN' : 'IDLE'
          }
        }

        // 更新星星粒子
        for (let i = starParticles.length - 1; i >= 0; i--) {
          const sp = starParticles[i]
          sp.life -= dt * 0.75
          sp.mesh.position.x += sp.vx * dt
          sp.mesh.position.y += sp.vy * dt
          sp.mesh.position.z += sp.vz * dt
          sp.mesh.rotation.y += dt * 4
          sp.mesh.scale.setScalar(Math.max(0.01, sp.life))
          if (sp.life <= 0) {
            starsGroup.remove(sp.mesh)
            starParticles.splice(i, 1)
          }
        }

        // 追球物理与路径状态
        if (ballPhase === 'FLYING') {
          ballVel.y -= 9.5 * dt
          ball.position.addScaledVector(ballVel, dt)
          ball.rotation.x += dt * 6
          if (ball.position.y <= 0.21) {
            ball.position.y = 0.21
            if (Math.abs(ballVel.y) > 0.85) {
              ballVel.y = -ballVel.y * 0.45
              ballVel.x *= 0.65
              ballVel.z *= 0.65
            } else {
              ballPhase = 'FETCHING'
            }
          }
        } else if (ballPhase === 'FETCHING') {
          const dx = ball.position.x - puppyGroup.position.x
          const dz = ball.position.z - puppyGroup.position.z
          const dist = Math.hypot(dx, dz)
          if (dist > 0.35) {
            const speed = 2.15
            puppyGroup.position.x += (dx / dist) * speed * dt
            puppyGroup.position.z += (dz / dist) * speed * dt
            puppyGroup.rotation.y = Math.atan2(dx, dz)
          } else {
            ballPhase = 'RETURNING'
          }
        } else if (ballPhase === 'RETURNING') {
          const distHome = Math.hypot(puppyGroup.position.x, puppyGroup.position.z)
          if (distHome > 0.16) {
            const speed = 1.9
            puppyGroup.position.x += (-puppyGroup.position.x / distHome) * speed * dt
            puppyGroup.position.z += (-puppyGroup.position.z / distHome) * speed * dt
            puppyGroup.rotation.y = Math.atan2(-puppyGroup.position.x, -puppyGroup.position.z)
            ball.position.set(
              puppyGroup.position.x + Math.sin(puppyGroup.rotation.y) * 0.48,
              0.38,
              puppyGroup.position.z + Math.cos(puppyGroup.rotation.y) * 0.48,
            )
          } else {
            puppyGroup.position.set(0, 0, 0)
            puppyGroup.rotation.y = 0.22
            ball.position.set(0.55, 0.21, 0.68)
            ballPhase = 'IDLE'
            setMode('CELEBRATE', 2.4)
          }
        } else if (mode === 'EAT_TREAT') {
          const tx = -0.92 - puppyGroup.position.x
          const tz = 0.62 - puppyGroup.position.z
          const dist = Math.hypot(tx, tz)
          if (dist > 0.08) {
            puppyGroup.position.x += (tx / dist) * 1.4 * dt
            puppyGroup.position.z += (tz / dist) * 1.4 * dt
            puppyGroup.rotation.y = Math.atan2(-1.35 - puppyGroup.position.x, 0.85 - puppyGroup.position.z)
          } else {
            puppyGroup.rotation.y = Math.atan2(-1.35 - puppyGroup.position.x, 0.85 - puppyGroup.position.z)
          }
        } else {
          // 平滑回到舞台中央微面向镜头
          puppyGroup.position.x = THREE.MathUtils.lerp(puppyGroup.position.x, 0, dt * 3.5)
          puppyGroup.position.z = THREE.MathUtils.lerp(puppyGroup.position.z, 0, dt * 3.5)
          if (mode === 'CELEBRATE') {
            puppyGroup.rotation.y += dt * 4.5
          } else {
            puppyGroup.rotation.y = THREE.MathUtils.lerp(puppyGroup.rotation.y, 0.16, dt * 4)
          }
        }

        // 肢体、尾巴与头部动作
        const isRunning = ballPhase === 'FETCHING' || ballPhase === 'RETURNING'
        const tailFreq = mode === 'HAPPY' || mode === 'CELEBRATE' || isRunning ? 15 : 4.5
        tailPivot.rotation.z = Math.sin(elapsed * tailFreq) * (isRunning ? 0.55 : 0.35)

        if (isRunning) {
          const stride = Math.sin(elapsed * 16) * 0.55
          legFL.rotation.x = stride
          legBR.rotation.x = stride
          legFR.rotation.x = -stride
          legBL.rotation.x = -stride
          bodyPivot.position.y = 0.48 + Math.abs(Math.sin(elapsed * 16)) * 0.08
          headGroup.rotation.x = 0.08
          headGroup.rotation.z = 0
        } else if (mode === 'HAPPY' || mode === 'CELEBRATE') {
          const hop = Math.abs(Math.sin(elapsed * 8.5)) * 0.24
          bodyPivot.position.y = 0.48 + hop
          legFL.rotation.x = -hop * 1.4
          legFR.rotation.x = -hop * 1.4
          legBL.rotation.x = 0.15
          legBR.rotation.x = 0.15
          headGroup.rotation.z = Math.sin(elapsed * 7) * 0.15
          headGroup.rotation.x = -0.1
        } else if (mode === 'EAT_TREAT') {
          bodyPivot.position.y = 0.46
          headGroup.rotation.x = 0.55 + Math.sin(elapsed * 12) * 0.14
          headGroup.rotation.z = 0
          legFL.rotation.x = 0
          legFR.rotation.x = 0
          legBL.rotation.x = 0
          legBR.rotation.x = 0
        } else if (mode === 'SIT_LISTEN') {
          bodyPivot.position.y = 0.4
          headGroup.rotation.z = 0.25
          headGroup.rotation.x = -0.08
          legBL.rotation.x = -0.65
          legBR.rotation.x = -0.65
          legFL.rotation.x = 0
          legFR.rotation.x = 0
        } else {
          // IDLE 自然呼吸
          bodyPivot.position.y = 0.48 + Math.sin(elapsed * 2.5) * 0.015
          headGroup.rotation.z = Math.sin(elapsed * 1.2) * 0.08
          headGroup.rotation.x = Math.sin(elapsed * 2.2) * 0.03
          legFL.rotation.x = 0
          legFR.rotation.x = 0
          legBL.rotation.x = 0
          legBR.rotation.x = 0
        }

        renderer.render(scene, camera)
      }
      rafId = requestAnimationFrame(animate)

      return () => {
        cancelAnimationFrame(rafId)
        resizeObserver.disconnect()
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
        scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose()
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose())
            } else {
              obj.material.dispose()
            }
          }
        })
        renderer.dispose()
      }
    }, [onBallThrown, onPuppyClicked])

    if (webglError) {
      return (
        <div className="edu-pet-fallback">
          <div style={{ fontSize: 38 }}>🐶</div>
          <strong>3D 伴学小狗互动区</strong>
          <div className="muted-xs">{webglError}（仍可通过按钮与小狗文字互动）</div>
          {speech && <div className="edu-pet-speech">{speech}</div>}
        </div>
      )
    }

    return (
      <div className="edu-pet-canvas-wrap">
        {speech && <div className="edu-pet-speech">{speech}</div>}
        <div ref={hostRef} className="edu-pet-canvas-host" title="点击小狗摸摸头，或点击草坪任意位置扔球玩！" />
        <div className="edu-pet-hint muted-xs">提示：点击草坪任意位置扔球，或直接点击小狗摸摸头</div>
      </div>
    )
  },
)
