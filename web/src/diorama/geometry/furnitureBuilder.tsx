import { useEffect, useMemo } from 'react'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { FurnitureSpec } from '../types'

interface FurnitureLayerProps {
  items: FurnitureSpec[]
  fabricBump: THREE.CanvasTexture
  contactShadowTex: THREE.CanvasTexture
  lightsMasterOn: boolean
}

const SHADOW_SKIP = new Set(['acWall', 'curtain'])

const PALETTE = {
  cream: '#E3DCD0',
  creamSoft: '#D6CEC0',
  linen: '#C8BFAF',
  oak: '#A9835D',
  oakDark: '#6B4E37', // deep walnut matching reference screenshots
  walnut: '#593F2C',
  morandiGrey: '#868D92',
  morandiDark: '#555B61',
  morandiSage: '#7B8E7E',
  ceramic: '#EBE7E0',
  quartz: '#D4D0C8',
  metalDark: '#303438',
  metalSilver: '#B4B9BC',
  brass: '#C4A268',
  leafDark: '#3A543E',
  leafMid: '#4E6E52',
  terracotta: '#A3745B',
  screenBlack: '#15191D',
  mirror: '#BCC9D2',
}

function BedAssembly({
  item,
  fabricBump,
  lightsMasterOn,
  isAzure,
}: {
  item: FurnitureSpec
  fabricBump: THREE.CanvasTexture
  lightsMasterOn: boolean
  isAzure: boolean
}) {
  const [w, d] = item.size
  const accent = item.accentColor ?? PALETTE.morandiGrey
  return (
    <group>
      {/* Hidden warm amber LED cove strip behind headboard */}
      <mesh position={[0, 0.94, -d / 2 + 0.01]}>
        <boxGeometry args={[w - 0.12, 0.025, 0.025]} />
        <meshStandardMaterial
          color="#FFD6A0"
          emissive="#FFB262"
          emissiveIntensity={lightsMasterOn && !isAzure ? 1.75 : 0.25}
          toneMapped={false}
        />
      </mesh>
      {/* Subtle plinth legs */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}_${sz}`} position={[sx * (w / 2 - 0.14), 0.04, sz * (d / 2 - 0.14)]} castShadow>
            <cylinderGeometry args={[0.028, 0.022, 0.08, 10]} />
            <meshStandardMaterial color={PALETTE.walnut} roughness={0.78} />
          </mesh>
        )),
      )}
      {/* Wooden bed base frame */}
      <RoundedBox args={[w, 0.19, d]} radius={0.03} smoothness={3} position={[0, 0.165, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.oak} roughness={0.74} />
      </RoundedBox>
      {/* Upholstered tall headboard at -Z */}
      <RoundedBox args={[w + 0.08, 0.96, 0.09]} radius={0.03} smoothness={3} position={[0, 0.50, -d / 2 + 0.04]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.creamSoft} bumpMap={fabricBump} bumpScale={0.008} roughness={0.94} />
      </RoundedBox>
      {/* Vertical cushion channel accent on headboard */}
      {[-0.28, 0, 0.28].map((rx, i) => (
        <RoundedBox
          key={i}
          args={[w * 0.27, 0.68, 0.04]}
          radius={0.02}
          smoothness={2}
          position={[rx * w, 0.61, -d / 2 + 0.095]}
          castShadow
        >
          <meshStandardMaterial color={PALETTE.cream} bumpMap={fabricBump} bumpScale={0.008} roughness={0.94} />
        </RoundedBox>
      ))}
      {/* Thick rounded mattress */}
      <RoundedBox args={[w - 0.08, 0.20, d - 0.12]} radius={0.045} smoothness={3} position={[0, 0.34, 0.03]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.cream} bumpMap={fabricBump} bumpScale={0.008} roughness={0.95} />
      </RoundedBox>
      {/* Folded duvet comforter with Morandi accent */}
      <RoundedBox args={[w - 0.02, 0.12, d * 0.68]} radius={0.05} smoothness={3} position={[0, 0.435, d * 0.16]} castShadow receiveShadow>
        <meshStandardMaterial color={accent} bumpMap={fabricBump} bumpScale={0.01} roughness={0.95} />
      </RoundedBox>
      {/* Soft top folded sheet cuff */}
      <RoundedBox args={[w - 0.01, 0.065, 0.25]} radius={0.03} smoothness={3} position={[0, 0.485, -d * 0.10]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.cream} bumpMap={fabricBump} bumpScale={0.009} roughness={0.95} />
      </RoundedBox>
      {/* Throw runner blanket near foot */}
      <RoundedBox args={[w + 0.015, 0.04, 0.34]} radius={0.02} smoothness={2} position={[0, 0.495, d * 0.34]} castShadow>
        <meshStandardMaterial color={PALETTE.linen} bumpMap={fabricBump} bumpScale={0.01} roughness={0.96} />
      </RoundedBox>
      {/* Two plush main pillows + front accent pillows */}
      {[-w * 0.23, w * 0.23].map((px, i) => (
        <group key={i} position={[px, 0.50, -d / 2 + 0.34]}>
          <RoundedBox args={[w * 0.38, 0.125, 0.36]} radius={0.055} smoothness={3} rotation={[0.16, 0, 0]} castShadow receiveShadow>
            <meshStandardMaterial color={PALETTE.ceramic} bumpMap={fabricBump} bumpScale={0.008} roughness={0.94} />
          </RoundedBox>
          <RoundedBox args={[w * 0.25, 0.105, 0.18]} radius={0.045} smoothness={3} position={[0, 0.02, 0.20]} rotation={[0.28, 0, 0]} castShadow>
            <meshStandardMaterial color={accent} bumpMap={fabricBump} bumpScale={0.009} roughness={0.95} />
          </RoundedBox>
        </group>
      ))}
    </group>
  )
}

function NightstandAssembly({
  item,
  lightsMasterOn,
  isAzure,
}: {
  item: FurnitureSpec
  lightsMasterOn: boolean
  isAzure: boolean
}) {
  const [w, d, h] = item.size
  return (
    <group>
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}_${sz}`} position={[sx * (w / 2 - 0.06), 0.07, sz * (d / 2 - 0.06)]} castShadow>
            <cylinderGeometry args={[0.018, 0.013, 0.14, 8]} />
            <meshStandardMaterial color={PALETTE.walnut} roughness={0.78} />
          </mesh>
        )),
      )}
      <RoundedBox args={[w, h - 0.12, d]} radius={0.025} smoothness={3} position={[0, 0.12 + (h - 0.12) / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.oak} roughness={0.76} />
      </RoundedBox>
      <RoundedBox args={[w - 0.05, (h - 0.20) * 0.48, 0.02]} radius={0.01} smoothness={2} position={[0, h - 0.14, d / 2 + 0.005]}>
        <meshStandardMaterial color={PALETTE.cream} roughness={0.86} />
      </RoundedBox>
      <mesh position={[0, h - 0.14, d / 2 + 0.024]}>
        <sphereGeometry args={[0.014, 10, 10]} />
        <meshStandardMaterial color={PALETTE.brass} metalness={0.78} roughness={0.28} />
      </mesh>
      {/* Warm ceramic bedside lamp */}
      <group position={[0, h, -0.02]}>
        <mesh position={[0, 0.06, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.06, 0.12, 14]} />
          <meshStandardMaterial color={PALETTE.ceramic} roughness={0.62} />
        </mesh>
        <mesh position={[0, 0.17, 0]} castShadow>
          <cylinderGeometry args={[0.07, 0.10, 0.11, 16]} />
          <meshStandardMaterial
            color="#FFF2DC"
            roughness={0.82}
            emissive="#FFB86C"
            emissiveIntensity={lightsMasterOn && !isAzure ? 1.55 : 0.22}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  )
}

function WardrobeAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  const doors = Math.max(2, Math.round(w / 0.52))
  const doorW = (w - 0.04) / doors
  return (
    <group>
      {/* Plinth base */}
      <mesh position={[0, 0.035, 0]} castShadow receiveShadow>
        <boxGeometry args={[w - 0.02, 0.07, d - 0.04]} />
        <meshStandardMaterial color={PALETTE.walnut} roughness={0.82} />
      </mesh>
      {/* Main cream carcass */}
      <RoundedBox args={[w, h - 0.07, d]} radius={0.018} smoothness={2} position={[0, 0.07 + (h - 0.07) / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.cream} roughness={0.84} />
      </RoundedBox>
      {/* Vertical panel door seams & slim oak handles */}
      {Array.from({ length: doors }).map((_, i) => {
        const cx = -w / 2 + 0.02 + (i + 0.5) * doorW
        return (
          <group key={i} position={[cx, h * 0.52, d / 2 + 0.008]}>
            <mesh>
              <boxGeometry args={[doorW - 0.012, h - 0.13, 0.012]} />
              <meshStandardMaterial color={i % 2 === 0 ? '#F2EFE9' : '#ECE8DF'} roughness={0.82} />
            </mesh>
            <mesh position={[i % 2 === 0 ? doorW * 0.36 : -doorW * 0.36, -0.1, 0.014]}>
              <boxGeometry args={[0.014, 0.42, 0.016]} />
              <meshStandardMaterial color={PALETTE.oakDark} roughness={0.72} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

function SofaAssembly({ item, fabricBump }: { item: FurnitureSpec; fabricBump: THREE.CanvasTexture }) {
  const [w, d] = item.size
  const accent = item.accentColor ?? PALETTE.morandiSage
  const seatW = (w - 0.28) / 3
  return (
    <group>
      {/* Tapered oak legs */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}_${sz}`} position={[sx * (w / 2 - 0.16), 0.055, sz * (d / 2 - 0.14)]} castShadow>
            <cylinderGeometry args={[0.022, 0.016, 0.11, 10]} />
            <meshStandardMaterial color={PALETTE.walnut} roughness={0.76} />
          </mesh>
        )),
      )}
      <RoundedBox args={[w, 0.17, d]} radius={0.04} smoothness={3} position={[0, 0.185, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.oak} roughness={0.74} />
      </RoundedBox>
      <RoundedBox args={[w - 0.04, 0.56, 0.18]} radius={0.06} smoothness={3} position={[0, 0.52, -d / 2 + 0.10]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.creamSoft} bumpMap={fabricBump} bumpScale={0.008} roughness={0.94} />
      </RoundedBox>
      {[-1, 1].map((side) => (
        <RoundedBox
          key={side}
          args={[0.16, 0.42, d - 0.04]}
          radius={0.055}
          smoothness={3}
          position={[side * (w / 2 - 0.08), 0.43, 0.01]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color={PALETTE.creamSoft} bumpMap={fabricBump} bumpScale={0.008} roughness={0.94} />
        </RoundedBox>
      ))}
      {[-1, 0, 1].map((idx) => (
        <group key={idx} position={[idx * seatW, 0, 0]}>
          <RoundedBox args={[seatW - 0.02, 0.16, d - 0.22]} radius={0.048} smoothness={3} position={[0, 0.34, 0.07]} castShadow receiveShadow>
            <meshStandardMaterial color={PALETTE.cream} bumpMap={fabricBump} bumpScale={0.009} roughness={0.95} />
          </RoundedBox>
          <RoundedBox
            args={[seatW - 0.03, 0.38, 0.16]}
            radius={0.055}
            smoothness={3}
            position={[0, 0.59, -d / 2 + 0.24]}
            rotation={[-0.14, 0, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={PALETTE.cream} bumpMap={fabricBump} bumpScale={0.009} roughness={0.95} />
          </RoundedBox>
        </group>
      ))}
      <RoundedBox args={[0.36, 0.32, 0.12]} radius={0.045} smoothness={3} position={[-w / 2 + 0.34, 0.56, -0.08]} rotation={[-0.2, 0.35, -0.15]} castShadow>
        <meshStandardMaterial color={accent} bumpMap={fabricBump} bumpScale={0.01} roughness={0.95} />
      </RoundedBox>
      <RoundedBox args={[0.32, 0.28, 0.11]} radius={0.04} smoothness={3} position={[w / 2 - 0.32, 0.55, -0.06]} rotation={[-0.18, -0.4, 0.18]} castShadow>
        <meshStandardMaterial color={PALETTE.morandiGrey} bumpMap={fabricBump} bumpScale={0.01} roughness={0.95} />
      </RoundedBox>
      <RoundedBox args={[0.30, 0.26, 0.11]} radius={0.04} smoothness={3} position={[w / 2 - 0.58, 0.54, -0.10]} rotation={[-0.22, -0.2, 0.08]} castShadow>
        <meshStandardMaterial color={PALETTE.linen} bumpMap={fabricBump} bumpScale={0.01} roughness={0.95} />
      </RoundedBox>
    </group>
  )
}

function CoffeeTableAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  return (
    <group>
      {/* Chamfered wooden legs */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh
            key={`${sx}_${sz}`}
            position={[sx * (w / 2 - 0.16), h * 0.46, sz * (d / 2 - 0.12)]}
            rotation={[sz * 0.08, 0, -sx * 0.08]}
            castShadow
          >
            <cylinderGeometry args={[0.024, 0.017, h * 0.92, 10]} />
            <meshStandardMaterial color={PALETTE.oakDark} roughness={0.78} />
          </mesh>
        )),
      )}
      {/* Lower slatted shelf */}
      <RoundedBox args={[w * 0.78, 0.024, d * 0.68]} radius={0.01} smoothness={2} position={[0, h * 0.34, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.creamSoft} roughness={0.82} />
      </RoundedBox>
      {/* Rounded light oak tabletop */}
      <RoundedBox args={[w, 0.048, d]} radius={0.024} smoothness={4} position={[0, h - 0.024, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.oak} roughness={0.78} />
      </RoundedBox>
      {/* Ceramic tray + teapot + miniature vase */}
      <RoundedBox args={[0.38, 0.018, 0.24]} radius={0.008} smoothness={2} position={[-0.12, h + 0.009, 0.04]} castShadow>
        <meshStandardMaterial color={PALETTE.cream} roughness={0.72} />
      </RoundedBox>
      <mesh position={[-0.18, h + 0.06, 0.04]} castShadow>
        <cylinderGeometry args={[0.048, 0.06, 0.10, 14]} />
        <meshStandardMaterial color={PALETTE.morandiGrey} roughness={0.55} />
      </mesh>
      <mesh position={[0.20, h + 0.065, -0.08]} castShadow>
        <cylinderGeometry args={[0.026, 0.046, 0.13, 14]} />
        <meshStandardMaterial color={PALETTE.ceramic} roughness={0.48} />
      </mesh>
      {/* Small art book stack */}
      <RoundedBox args={[0.24, 0.032, 0.18]} radius={0.006} smoothness={2} position={[0.24, h + 0.016, 0.12]} rotation={[0, 0.18, 0]} castShadow>
        <meshStandardMaterial color={PALETTE.morandiSage} roughness={0.88} />
      </RoundedBox>
    </group>
  )
}

function TvCabinetAssembly({
  item,
  lightsMasterOn,
  isAzure,
}: {
  item: FurnitureSpec
  lightsMasterOn: boolean
  isAzure: boolean
}) {
  const [w, d, h] = item.size
  return (
    <group>
      {/* Wall-mounted feature wood slat backdrop behind TV */}
      <RoundedBox args={[w + 0.24, 1.92, 0.04]} radius={0.015} smoothness={2} position={[0, 1.04, -d / 2 + 0.01]} castShadow receiveShadow>
        <meshStandardMaterial color="#CFC6B8" roughness={0.86} />
      </RoundedBox>
      {/* Hidden warm amber LED strips framing TV backdrop (selective Bloom) */}
      <mesh position={[0, 1.99, -d / 2 + 0.032]}>
        <boxGeometry args={[w + 0.12, 0.025, 0.024]} />
        <meshStandardMaterial
          color="#FFD7A6"
          emissive="#FFB262"
          emissiveIntensity={lightsMasterOn && !isAzure ? 1.85 : 0.2}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 0.14, -d / 2 + 0.06]}>
        <boxGeometry args={[w - 0.1, 0.022, 0.022]} />
        <meshStandardMaterial
          color="#FFD7A6"
          emissive="#FFB262"
          emissiveIntensity={lightsMasterOn && !isAzure ? 1.55 : 0.15}
          toneMapped={false}
        />
      </mesh>
      {/* Low oak legs */}
      {[-0.42, 0, 0.42].map((rx, i) => (
        <mesh key={i} position={[rx * w, 0.06, 0]} castShadow>
          <boxGeometry args={[0.05, 0.12, d - 0.10]} />
          <meshStandardMaterial color={PALETTE.walnut} roughness={0.80} />
        </mesh>
      ))}
      {/* Main console cabinet */}
      <RoundedBox args={[w, h - 0.12, d]} radius={0.02} smoothness={3} position={[0, 0.12 + (h - 0.12) / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.cream} roughness={0.82} />
      </RoundedBox>
      {/* Oak top slab */}
      <RoundedBox args={[w + 0.02, 0.032, d + 0.02]} radius={0.012} smoothness={2} position={[0, h - 0.012, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.oak} roughness={0.78} />
      </RoundedBox>
      {/* Minimalist wall-hung TV screen */}
      <group position={[0, 1.18, -d / 2 + 0.08]}>
        <RoundedBox args={[1.56, 0.88, 0.036]} radius={0.015} smoothness={2} castShadow>
          <meshStandardMaterial color={PALETTE.metalDark} roughness={0.42} metalness={0.55} />
        </RoundedBox>
        <mesh position={[0, 0, 0.02]}>
          <planeGeometry args={[1.50, 0.82]} />
          <meshStandardMaterial color={PALETTE.screenBlack} roughness={0.20} metalness={0.25} />
        </mesh>
      </group>
      {/* Small decorative ceramic pot */}
      <mesh position={[w * 0.36, h + 0.08, 0.04]} castShadow>
        <cylinderGeometry args={[0.05, 0.038, 0.16, 12]} />
        <meshStandardMaterial color={PALETTE.terracotta} roughness={0.78} />
      </mesh>
    </group>
  )
}

function DiningTableAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  return (
    <group>
      {/* 4 solid tapered oak legs */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}_${sz}`} position={[sx * (w / 2 - 0.14), (h - 0.04) / 2, sz * (d / 2 - 0.12)]} castShadow>
            <cylinderGeometry args={[0.032, 0.022, h - 0.04, 12]} />
            <meshStandardMaterial color={PALETTE.oakDark} roughness={0.78} />
          </mesh>
        )),
      )}
      {/* Apron frame */}
      <mesh position={[0, h - 0.08, 0]} castShadow>
        <boxGeometry args={[w - 0.24, 0.06, d - 0.20]} />
        <meshStandardMaterial color={PALETTE.oakDark} roughness={0.80} />
      </mesh>
      {/* Beveled rounded solid oak top */}
      <RoundedBox args={[w, 0.048, d]} radius={0.024} smoothness={4} position={[0, h - 0.024, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.oak} roughness={0.76} />
      </RoundedBox>
      {/* Centerpiece bowl + vase + minimalist greenery sprig */}
      <mesh position={[0, h + 0.028, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.09, 0.055, 16]} />
        <meshStandardMaterial color={PALETTE.cream} roughness={0.62} />
      </mesh>
      <mesh position={[0.02, h + 0.10, -0.02]} castShadow>
        <cylinderGeometry args={[0.03, 0.052, 0.12, 12]} />
        <meshStandardMaterial color={PALETTE.morandiSage} roughness={0.68} />
      </mesh>
      <mesh position={[0.02, h + 0.20, -0.02]} castShadow>
        <dodecahedronGeometry args={[0.055, 0]} />
        <meshStandardMaterial color={PALETTE.leafMid} roughness={0.88} />
      </mesh>
    </group>
  )
}

function DiningChairAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  const seatY = 0.44
  return (
    <group>
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh
            key={`${sx}_${sz}`}
            position={[sx * (w / 2 - 0.06), seatY / 2, sz * (d / 2 - 0.06)]}
            rotation={[sz * 0.06, 0, -sx * 0.06]}
            castShadow
          >
            <cylinderGeometry args={[0.017, 0.012, seatY, 8]} />
            <meshStandardMaterial color={PALETTE.oakDark} roughness={0.78} />
          </mesh>
        )),
      )}
      {/* Cushioned rounded seat */}
      <RoundedBox args={[w, 0.055, d]} radius={0.025} smoothness={3} position={[0, seatY, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.cream} roughness={0.90} />
      </RoundedBox>
      {/* Curved angled Morandi backrest */}
      <RoundedBox
        args={[w - 0.02, 0.31, 0.055]}
        radius={0.025}
        smoothness={3}
        position={[0, seatY + 0.19, -d / 2 + 0.04]}
        rotation={[-0.14, 0, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color={PALETTE.morandiGrey} roughness={0.88} />
      </RoundedBox>
    </group>
  )
}

function KitchenCounterLAssembly({
  item,
  lightsMasterOn,
  isAzure,
}: {
  item: FurnitureSpec
  lightsMasterOn: boolean
  isAzure: boolean
}) {
  const [w, d, h] = item.size
  const depth = 0.58
  return (
    <group>
      {/* Leg 0 along North wall (-Z) */}
      <RoundedBox args={[w, h - 0.04, depth]} radius={0.012} smoothness={2} position={[0, (h - 0.04) / 2, -d / 2 + depth / 2]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.creamSoft} roughness={0.84} />
      </RoundedBox>
      <mesh position={[0, h - 0.02, -d / 2 + depth / 2]} castShadow receiveShadow>
        <boxGeometry args={[w + 0.02, 0.04, depth + 0.02]} />
        <meshStandardMaterial color={PALETTE.quartz} roughness={0.76} />
      </mesh>
      {/* Double undermount sink + curved chrome faucet */}
      <group position={[0.02, h + 0.002, -d / 2 + depth / 2]}>
        <mesh>
          <boxGeometry args={[0.72, 0.012, 0.42]} />
          <meshStandardMaterial color="#8F9499" metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.14, -0.17]}>
          <cylinderGeometry args={[0.012, 0.012, 0.28, 10]} />
          <meshStandardMaterial color={PALETTE.metalSilver} metalness={0.8} roughness={0.25} />
        </mesh>
      </group>

      {/* Leg 1 along West wall (-X) */}
      <RoundedBox args={[depth, h - 0.04, d - depth]} radius={0.012} smoothness={2} position={[-w / 2 + depth / 2, (h - 0.04) / 2, depth / 2]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.creamSoft} roughness={0.84} />
      </RoundedBox>
      <mesh position={[-w / 2 + depth / 2, h - 0.02, depth / 2]} castShadow receiveShadow>
        <boxGeometry args={[depth + 0.02, 0.04, d - depth + 0.02]} />
        <meshStandardMaterial color={PALETTE.quartz} roughness={0.76} />
      </mesh>
      {/* Gas/induction hob with 2 burners */}
      <group position={[-w / 2 + depth / 2, h + 0.005, 0.25]}>
        <mesh>
          <boxGeometry args={[0.42, 0.012, 0.68]} />
          <meshStandardMaterial color="#25282B" roughness={0.30} metalness={0.35} />
        </mesh>
        {[-0.17, 0.17].map((rz, i) => (
          <mesh key={i} position={[0, 0.01, rz]} rotation={[-Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.09, 0.012, 8, 20]} />
            <meshStandardMaterial color="#4A4E52" metalness={0.6} roughness={0.4} />
          </mesh>
        ))}
      </group>

      {/* Minimalist upper wall cabinets & range hood on West wall */}
      <RoundedBox args={[0.34, 0.56, d - 0.15]} radius={0.015} smoothness={2} position={[-w / 2 + 0.18, 1.76, 0.05]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.cream} roughness={0.84} />
      </RoundedBox>
      {/* Hidden warm under-cabinet LED task strip */}
      <mesh position={[-w / 2 + 0.30, 1.468, 0.05]}>
        <boxGeometry args={[0.03, 0.018, d - 0.32]} />
        <meshStandardMaterial
          color="#FFE8CC"
          emissive="#FFCC90"
          emissiveIntensity={lightsMasterOn && !isAzure ? 1.55 : 0.2}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[-w / 2 + 0.30, 1.46, 0.25]} castShadow>
        <boxGeometry args={[0.46, 0.14, 0.72]} />
        <meshStandardMaterial color={PALETTE.morandiDark} metalness={0.45} roughness={0.40} />
      </mesh>
    </group>
  )
}

function FridgeAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  return (
    <group>
      <RoundedBox args={[w, h, d]} radius={0.03} smoothness={3} position={[0, h / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#CFD2D4" metalness={0.28} roughness={0.52} />
      </RoundedBox>
      {/* Door vertical seam */}
      <mesh position={[0, h / 2, d / 2 + 0.005]}>
        <boxGeometry args={[0.012, h - 0.08, 0.01]} />
        <meshStandardMaterial color={PALETTE.metalDark} roughness={0.5} />
      </mesh>
      {/* Recessed side pulls */}
      {[-0.04, 0.04].map((ox, i) => (
        <mesh key={i} position={[ox, h * 0.56, d / 2 + 0.014]}>
          <boxGeometry args={[0.018, 0.44, 0.018]} />
          <meshStandardMaterial color="#8E9398" metalness={0.65} roughness={0.3} />
        </mesh>
      ))}
    </group>
  )
}

function ShoeCabinetAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  return (
    <group>
      <RoundedBox args={[w, h, d]} radius={0.02} smoothness={2} position={[0, h / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.cream} roughness={0.84} />
      </RoundedBox>
      <RoundedBox args={[w + 0.02, 0.035, d + 0.02]} radius={0.012} smoothness={2} position={[0, h + 0.005, 0]} castShadow>
        <meshStandardMaterial color={PALETTE.oak} roughness={0.78} />
      </RoundedBox>
      {/* Minimal ceramic key bowl & vase */}
      <mesh position={[-0.38, h + 0.09, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.06, 0.14, 12]} />
        <meshStandardMaterial color={PALETTE.morandiGrey} roughness={0.62} />
      </mesh>
      <mesh position={[0.42, h + 0.035, 0.02]} castShadow>
        <cylinderGeometry args={[0.08, 0.06, 0.04, 14]} />
        <meshStandardMaterial color={PALETTE.ceramic} roughness={0.58} />
      </mesh>
    </group>
  )
}

function ToiletAssembly() {
  return (
    <group>
      {/* Tank */}
      <RoundedBox args={[0.38, 0.68, 0.20]} radius={0.03} smoothness={2} position={[0, 0.34, -0.22]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.ceramic} roughness={0.38} />
      </RoundedBox>
      {/* Bowl base + seat */}
      <RoundedBox args={[0.36, 0.38, 0.44]} radius={0.09} smoothness={3} position={[0, 0.19, 0.08]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.ceramic} roughness={0.36} />
      </RoundedBox>
      {/* Lid */}
      <RoundedBox args={[0.35, 0.04, 0.42]} radius={0.02} smoothness={2} position={[0, 0.40, 0.08]} castShadow>
        <meshStandardMaterial color="#FFFFFF" roughness={0.32} />
      </RoundedBox>
    </group>
  )
}

function VanityAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  return (
    <group>
      {/* Floating wood cabinet */}
      <RoundedBox args={[w, 0.48, d]} radius={0.02} smoothness={2} position={[0, h - 0.28, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.oak} roughness={0.78} />
      </RoundedBox>
      {/* Quartz countertop & integrated sink */}
      <RoundedBox args={[w + 0.02, 0.045, d + 0.02]} radius={0.014} smoothness={2} position={[0, h - 0.02, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={PALETTE.ceramic} roughness={0.42} />
      </RoundedBox>
      {/* Faucet */}
      <mesh position={[0, h + 0.08, -d / 2 + 0.08]} castShadow>
        <cylinderGeometry args={[0.014, 0.016, 0.14, 10]} />
        <meshStandardMaterial color={PALETTE.metalSilver} metalness={0.8} roughness={0.25} />
      </mesh>
      {/* Mirror mounted above */}
      <RoundedBox args={[w * 0.72, 0.72, 0.03]} radius={0.03} smoothness={2} position={[0, 1.48, -d / 2 + 0.02]}>
        <meshStandardMaterial color={PALETTE.mirror} metalness={0.82} roughness={0.14} />
      </RoundedBox>
    </group>
  )
}

function ShowerAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  return (
    <group>
      {/* Low shower curb */}
      <mesh position={[0, 0.03, d / 2]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.06, 0.05]} />
        <meshStandardMaterial color={PALETTE.morandiGrey} roughness={0.80} />
      </mesh>
      {/* Glass screen partition */}
      <mesh position={[0, h * 0.5, d / 2]}>
        <boxGeometry args={[w, h * 0.96, 0.016]} />
        <meshPhysicalMaterial color="#CFE0EA" transparent opacity={0.26} roughness={0.08} metalness={0.12} depthWrite={false} />
      </mesh>
      {/* Rainfall showerhead column */}
      <mesh position={[0, 1.15, -d / 2 + 0.08]} castShadow>
        <cylinderGeometry args={[0.016, 0.016, 1.45, 10]} />
        <meshStandardMaterial color={PALETTE.metalSilver} metalness={0.82} roughness={0.25} />
      </mesh>
      <mesh position={[0, 1.92, -d / 2 + 0.24]} castShadow>
        <cylinderGeometry args={[0.11, 0.11, 0.018, 16]} />
        <meshStandardMaterial color={PALETTE.metalSilver} metalness={0.82} roughness={0.24} />
      </mesh>
    </group>
  )
}

function WasherAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  return (
    <group>
      <RoundedBox args={[w, h, d]} radius={0.025} smoothness={3} position={[0, h / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#F2F1ED" roughness={0.55} />
      </RoundedBox>
      {/* Front dark glass drum ring */}
      <mesh position={[0, h * 0.45, d / 2 + 0.012]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.19, 0.19, 0.03, 20]} />
        <meshStandardMaterial color="#2A2F35" roughness={0.25} metalness={0.45} />
      </mesh>
      <mesh position={[0, h * 0.45, d / 2 + 0.022]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.19, 0.02, 8, 22]} />
        <meshStandardMaterial color={PALETTE.metalSilver} metalness={0.65} roughness={0.32} />
      </mesh>
    </group>
  )
}

function CurtainPanelMesh({
  width,
  height,
  side,
  fabricBump,
}: {
  width: number
  height: number
  side: -1 | 1
  fabricBump: THREE.CanvasTexture
}) {
  // Continuous sine-wave pleated fabric drape (eliminates picket-fence stick defect!)
  const geom = useMemo(() => {
    const segX = 22
    const segY = 8
    const g = new THREE.PlaneGeometry(width, height, segX, segY)
    const pos = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i)
      const py = pos.getY(i)
      const nx = px / width + 0.5
      const ny = 0.5 - py / height
      const waveFreq = Math.PI * 5.0
      const depth = 0.048 * (0.65 + 0.45 * ny)
      const z = Math.sin(nx * waveFreq) * depth
      const gather = side * (1 - ny) * 0.025
      pos.setZ(i, z)
      pos.setX(i, px + gather)
    }
    g.computeVertexNormals()
    return g
  }, [width, height, side])

  useEffect(() => () => geom.dispose(), [geom])

  return (
    <mesh geometry={geom} position={[side * (width * 0.62), height / 2, 0]} castShadow receiveShadow>
      <meshStandardMaterial
        color="#DDD6C9"
        bumpMap={fabricBump}
        bumpScale={0.004}
        roughness={0.94}
        metalness={0}
        transparent
        opacity={0.78}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

function CurtainAssembly({ item, fabricBump }: { item: FurnitureSpec; fabricBump: THREE.CanvasTexture }) {
  const [w, , h] = item.size
  const panelW = Math.max(0.32, w * 0.24)
  const clampedH = Math.min(h, 2.08)
  return (
    <group>
      {/* Sleek dark anodized curtain rail across window */}
      <mesh position={[0, clampedH + 0.02, 0]}>
        <boxGeometry args={[w * 0.96, 0.024, 0.036]} />
        <meshStandardMaterial color="#3F4449" roughness={0.5} metalness={0.55} />
      </mesh>
      {/* Left & Right gathered wavy sheer linen drapes */}
      <group position={[-w * 0.30, 0, 0]}>
        <CurtainPanelMesh width={panelW} height={clampedH} side={-1} fabricBump={fabricBump} />
      </group>
      <group position={[w * 0.30, 0, 0]}>
        <CurtainPanelMesh width={panelW} height={clampedH} side={1} fabricBump={fabricBump} />
      </group>
    </group>
  )
}

function PlantAssembly({ item }: { item: FurnitureSpec }) {
  const [, , h] = item.size
  return (
    <group>
      {/* Minimalist ceramic planter pot */}
      <mesh position={[0, 0.20, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.19, 0.14, 0.40, 16]} />
        <meshStandardMaterial color={PALETTE.creamSoft} roughness={0.78} />
      </mesh>
      <mesh position={[0, 0.39, 0]}>
        <cylinderGeometry args={[0.17, 0.17, 0.02, 14]} />
        <meshStandardMaterial color="#594C40" roughness={0.95} />
      </mesh>
      {/* Branching trunks */}
      <mesh position={[0, 0.62, 0]} castShadow>
        <cylinderGeometry args={[0.016, 0.024, 0.46, 8]} />
        <meshStandardMaterial color={PALETTE.walnut} roughness={0.88} />
      </mesh>
      {/* Multi-cluster foliage leaves (organic low-poly architectural diorama style) */}
      {[
        [0, h * 0.72, 0, 0.21, PALETTE.leafMid],
        [0.14, h * 0.64, 0.10, 0.15, PALETTE.leafDark],
        [-0.13, h * 0.68, -0.09, 0.16, PALETTE.leafDark],
        [0.08, h * 0.84, -0.07, 0.13, PALETTE.leafMid],
        [-0.08, h * 0.56, 0.12, 0.12, PALETTE.leafMid],
      ].map(([lx, ly, lz, r, c], i) => (
        <mesh key={i} position={[lx as number, ly as number, lz as number]} castShadow>
          <dodecahedronGeometry args={[r as number, 1]} />
          <meshStandardMaterial color={c as string} roughness={0.86} />
        </mesh>
      ))}
    </group>
  )
}

function AcWallAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  return (
    <RoundedBox args={[w, h, d]} radius={0.04} smoothness={3} position={[0, 1.86, 0]} castShadow>
      <meshStandardMaterial color="#F5F4F0" roughness={0.62} />
    </RoundedBox>
  )
}

function AcFloorAssembly({ item }: { item: FurnitureSpec }) {
  const [w, d, h] = item.size
  return (
    <group>
      <RoundedBox args={[w, h, d]} radius={0.06} smoothness={3} position={[0, h / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#F4F3EF" roughness={0.58} />
      </RoundedBox>
      <mesh position={[0, h * 0.62, d / 2 + 0.005]}>
        <boxGeometry args={[0.10, 0.64, 0.012]} />
        <meshStandardMaterial color="#4A4E52" roughness={0.4} />
      </mesh>
    </group>
  )
}

function FurnitureItem({
  item,
  fabricBump,
  contactShadowTex,
  lightsMasterOn,
}: {
  item: FurnitureSpec
  fabricBump: THREE.CanvasTexture
  contactShadowTex: THREE.CanvasTexture
  lightsMasterOn: boolean
}) {
  const isAzure = false
  const rotY = -(item.rotDeg * Math.PI) / 180
  const hasShadow = !SHADOW_SKIP.has(item.type)
  const sw = item.size[0] * 1.24
  const sd = item.size[1] * 1.24

  return (
    <group position={[item.position[0], 0, item.position[1]]} rotation={[0, rotY, 0]} name={item.id}>
      {hasShadow && (
        <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
          <planeGeometry args={[sw, sd]} />
          <meshBasicMaterial
            map={contactShadowTex}
            transparent
            opacity={0.62}
            depthWrite={false}
          />
        </mesh>
      )}
      {item.type === 'bed' && <BedAssembly item={item} fabricBump={fabricBump} lightsMasterOn={lightsMasterOn} isAzure={isAzure} />}
      {item.type === 'nightstand' && <NightstandAssembly item={item} lightsMasterOn={lightsMasterOn} isAzure={isAzure} />}
      {item.type === 'wardrobe' && <WardrobeAssembly item={item} />}
      {item.type === 'sofa' && <SofaAssembly item={item} fabricBump={fabricBump} />}
      {item.type === 'coffeeTable' && <CoffeeTableAssembly item={item} />}
      {item.type === 'tvCabinet' && <TvCabinetAssembly item={item} lightsMasterOn={lightsMasterOn} isAzure={isAzure} />}
      {item.type === 'diningTable' && <DiningTableAssembly item={item} />}
      {item.type === 'diningChair' && <DiningChairAssembly item={item} />}
      {item.type === 'kitchenCounterL' && <KitchenCounterLAssembly item={item} lightsMasterOn={lightsMasterOn} isAzure={isAzure} />}
      {item.type === 'fridge' && <FridgeAssembly item={item} />}
      {item.type === 'shoeCabinet' && <ShoeCabinetAssembly item={item} />}
      {item.type === 'toilet' && <ToiletAssembly />}
      {item.type === 'vanity' && <VanityAssembly item={item} />}
      {item.type === 'shower' && <ShowerAssembly item={item} />}
      {item.type === 'washer' && <WasherAssembly item={item} />}
      {item.type === 'curtain' && <CurtainAssembly item={item} fabricBump={fabricBump} />}
      {item.type === 'plant' && <PlantAssembly item={item} />}
      {item.type === 'acWall' && <AcWallAssembly item={item} />}
      {item.type === 'acFloor' && <AcFloorAssembly item={item} />}
    </group>
  )
}

export function FurnitureLayer({ items, fabricBump, contactShadowTex, lightsMasterOn }: FurnitureLayerProps) {
  return (
    <group name="furniture-layer">
      {items.map((item) => (
        <FurnitureItem
          key={item.id}
          item={item}
          fabricBump={fabricBump}
          contactShadowTex={contactShadowTex}
          lightsMasterOn={lightsMasterOn}
        />
      ))}
    </group>
  )
}
