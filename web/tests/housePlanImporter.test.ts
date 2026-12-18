import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {
  importDesignerPlanV2ToUnified,
  importHouseSpecToUnified,
  parseUploadedHouseJson,
  reconcileDeviceBindings,
} from '../src/home3d/housePlanImporter.ts'
import { computeHouseSectionHashes } from '../src/home3d/unifiedHouseSchema.ts'
import type { SmartHomeDeviceView } from '../src/types.ts'

const MOCK_DEVICES: SmartHomeDeviceView[] = [
  {
    id: 1,
    deviceKey: 'living_main_light',
    name: '客厅主吸顶灯',
    deviceType: 'LIGHT',
    roomCode: 'living_room',
    adapterType: 'VIRTUAL',
    isVirtual: true,
    haEntityId: null,
    online: true,
    powerWatts: 24,
    sensitiveControl: false,
    enabled: true,
    state: { power: true, brightness: 80, colorTemp: 4000 },
    capabilities: { power: true },
    position3d: { x: 8.5, y: 2.5, z: 8.5, rotY: 0, mountType: 'ceiling' },
    updatedAt: '2026-12-18T00:00:00Z',
  },
  {
    id: 2,
    deviceKey: 'living_tv',
    name: '客厅 75 寸电视',
    deviceType: 'TV',
    roomCode: 'living_room',
    adapterType: 'VIRTUAL',
    isVirtual: true,
    haEntityId: null,
    online: true,
    powerWatts: 1,
    sensitiveControl: false,
    enabled: true,
    state: { power: false },
    capabilities: { power: true },
    position3d: { x: 10.6, y: 1.0, z: 8.7, rotY: 0, mountType: 'wall' },
    updatedAt: '2026-12-18T00:00:00Z',
  },
  {
    id: 3,
    deviceKey: 'terrace_washer',
    name: '露台洗烘一体机',
    deviceType: 'WASHER',
    roomCode: 'terrace',
    adapterType: 'VIRTUAL',
    isVirtual: true,
    haEntityId: null,
    online: true,
    powerWatts: 1,
    sensitiveControl: false,
    enabled: true,
    state: { power: false },
    capabilities: { power: true },
    position3d: { x: 10.3, y: 0.45, z: 12.6, rotY: 0, mountType: 'floor' },
    updatedAt: '2026-12-18T00:00:00Z',
  },
]

test('imports real-4br-spec.json accurately with closed polygons and preserved device bindings', () => {
  const specPath = path.resolve(process.cwd(), 'public/floorplans/real-4br-spec.json')
  const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'))
  const model = importHouseSpecToUnified(spec, MOCK_DEVICES)

  assert.equal(model.schemaVersion, 'jarvis.house.v2')
  assert.equal(model.walls.length, 34, '34 wall segments must be preserved')
  assert.ok(model.rooms.length >= 11, 'all 11 labeled rooms must be imported')
  assert.equal(model.furniture.length, 51, 'all 51 furniture items from spec.json must be preserved')
  assert.equal(model.structs.length, 7, 'all 7 structs must be preserved')

  // 验证开放客餐厅多边形不重复渲染地板（避免 Z-fighting）
  const living = model.rooms.find((r) => r.name.includes('客厅'))
  const dining = model.rooms.find((r) => r.name.includes('餐厅'))
  assert.ok(living && dining)
  assert.ok(living.polygon.length >= 4, 'living room must solve into a closed polygon')
  assert.ok(
    living.renderFloor !== dining.renderFloor,
    'open-plan living and dining sharing one polygon must only render one floor mesh',
  )

  // 验证全屋总面积在合理范围（四室两厅两卫约 100~140 ㎡）
  assert.ok(model.house.totalAreaSqm > 90 && model.house.totalAreaSqm < 160, `unexpected area ${model.house.totalAreaSqm}`)

  // 验证设备绑定保留与跟随关联家具位移
  assert.equal(model.deviceBindings.length, MOCK_DEVICES.length)
  const tvBinding = model.deviceBindings.find((b) => b.deviceKey === 'living_tv')
  assert.ok(tvBinding?.furnitureId, 'living_tv should link to tvCabinet furniture item')

  // 模拟场景 A/C/E：移动电视柜并更换客厅地板材质 -> 校验哈希分区增量差异与设备绑定跟随
  const movedFurniture = model.furniture.map((f) =>
    f.furnitureId === tvBinding!.furnitureId
      ? { ...f, position: { ...f.position, x: f.position.x - 0.5 } }
      : f,
  )
  const updatedRooms = model.rooms.map((r) =>
    r.roomCode === 'living_room' ? { ...r, floorMaterial: 'oak' } : r,
  )
  const nextBindings = reconcileDeviceBindings(updatedRooms, movedFurniture, MOCK_DEVICES, model.deviceBindings)
  const nextModel = { ...model, rooms: updatedRooms, furniture: movedFurniture, deviceBindings: nextBindings }

  const h1 = computeHouseSectionHashes(model)
  const h2 = computeHouseSectionHashes(nextModel)
  assert.equal(h1.wallsHash, h2.wallsHash, 'wallsHash must stay unchanged when only furniture/material change')
  assert.notEqual(h1.roomsHash, h2.roomsHash, 'roomsHash must change when floor material changes')
  assert.notEqual(h1.furnitureHash, h2.furnitureHash, 'furnitureHash must change when furniture moves')
  const movedTv = nextBindings.find((b) => b.deviceKey === 'living_tv')
  assert.ok(Math.abs((movedTv?.position.x ?? 0) - (tvBinding!.position.x - 0.5)) < 0.01)
})

test('imports Plan v2 exported JSON accurately', () => {
  const planV2 = {
    version: 2,
    name: '测试导出的 Plan v2',
    height: 2800,
    nodes: [
      { id: 'n1', x: 0, y: 0 },
      { id: 'n2', x: 5000, y: 0 },
      { id: 'n3', x: 5000, y: 4000 },
      { id: 'n4', x: 0, y: 4000 },
    ],
    walls: [
      { id: 'w1', a: 'n1', b: 'n2', t: 240 },
      { id: 'w2', a: 'n2', b: 'n3', t: 240 },
      { id: 'w3', a: 'n3', b: 'n4', t: 240 },
      { id: 'w4', a: 'n4', b: 'n1', t: 240 },
    ],
    openings: [{ id: 'o1', wall: 'w1', type: 'window', s: 1200, e: 2800, sill: 900, head: 2400 }],
    rooms: [{ id: 'r1', x: 2500, y: 2000, name: '客厅', mat: 'marble' }],
    furniture: [{ id: 'f1', key: 'sofa', x: 2500, y: 1200, rot: 0, w: 2200, d: 950, h: 820 }],
  }
  const model = importDesignerPlanV2ToUnified(planV2, MOCK_DEVICES)
  assert.equal(model.walls.length, 4)
  assert.equal(model.walls[0].openings.length, 1)
  assert.equal(model.rooms[0].areaSqm, 20)
  assert.equal(model.furniture[0].modelKey, 'sofa')
  const parsedAgain = parseUploadedHouseJson(model, MOCK_DEVICES)
  assert.equal(parsedAgain.rooms.length, 1)
})
