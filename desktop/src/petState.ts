export type JarvisRuntimeState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'task_running'
  | 'task_success'
  | 'task_failed'
  | 'offline'

export type DogPosture = 'lying' | 'sitting' | 'standing'

export interface PetVisualReaction {
  jarvisState: JarvisRuntimeState
  posture: DogPosture
  moodLabel: string
  animationClass: string
  tailSpeed: 'slow' | 'normal' | 'happy' | 'still'
  earAlert: boolean
  noticeText: string
}

export interface PetSkinManifest {
  skinId: string
  name: string
  frameworkStatus: 'BASE_FRAMEWORK_DONE' | 'REAL_PET_VERIFIED'
  realisticNonAnthropomorphic: boolean
  clothesAllowed: false
  coatColor: string
  earColor: string
  muzzleColor: string
  eyeColor: string
  assets?: {
    lying?: string
    sitting?: string
    standing?: string
    happy?: string
    resting?: string
  }
}

export const DEFAULT_PET_SKIN: PetSkinManifest = {
  skinId: 'neutral-realistic-dog-base',
  name: '自然写实幼犬基础框架（等待真实小狗照片替换）',
  frameworkStatus: 'BASE_FRAMEWORK_DONE',
  realisticNonAnthropomorphic: true,
  clothesAllowed: false,
  coatColor: '#c98a4b',
  earColor: '#8d5524',
  muzzleColor: '#f1d5b1',
  eyeColor: '#1f1610',
}

const STATE_MAP: Record<JarvisRuntimeState, Omit<PetVisualReaction, 'jarvisState'>> = {
  idle: {
    posture: 'lying',
    moodLabel: '自然待机',
    animationClass: 'pet-anim-breathe',
    tailSpeed: 'slow',
    earAlert: false,
    noticeText: '趴着休息中（可点击切换趴/坐/站姿态）',
  },
  listening: {
    posture: 'sitting',
    moodLabel: '正在聆听',
    animationClass: 'pet-anim-attentive',
    tailSpeed: 'normal',
    earAlert: true,
    noticeText: '竖耳专注聆听主人说话',
  },
  thinking: {
    posture: 'sitting',
    moodLabel: '正在思考',
    animationClass: 'pet-anim-wait',
    tailSpeed: 'slow',
    earAlert: false,
    noticeText: '安静歪头等待指令处理',
  },
  speaking: {
    posture: 'sitting',
    moodLabel: '正在回复',
    animationClass: 'pet-anim-interact',
    tailSpeed: 'normal',
    earAlert: true,
    noticeText: '轻摇尾巴互动回应',
  },
  task_running: {
    posture: 'standing',
    moodLabel: '任务执行中',
    animationClass: 'pet-anim-watch',
    tailSpeed: 'normal',
    earAlert: true,
    noticeText: '站立关注任务进展',
  },
  task_success: {
    posture: 'standing',
    moodLabel: '任务完成',
    animationClass: 'pet-anim-happy',
    tailSpeed: 'happy',
    earAlert: true,
    noticeText: '开心摇尾巴庆祝任务完成',
  },
  task_failed: {
    posture: 'sitting',
    moodLabel: '任务异常',
    animationClass: 'pet-anim-alert',
    tailSpeed: 'still',
    earAlert: true,
    noticeText: '提醒主人注意处理异常',
  },
  offline: {
    posture: 'lying',
    moodLabel: '服务离线',
    animationClass: 'pet-anim-rest',
    tailSpeed: 'still',
    earAlert: false,
    noticeText: '家庭服务器离线，趴下闭目休息',
  },
}

export function normalizeJarvisState(raw: string | undefined | null): JarvisRuntimeState {
  const key = (raw || '').trim().toLowerCase()
  if (key in STATE_MAP) {
    return key as JarvisRuntimeState
  }
  if (key === 'error') return 'task_failed'
  if (key === 'paused') return 'idle'
  return 'idle'
}

export function mapJarvisStateToPetReaction(
  rawState: string | undefined | null,
  manualPostureOverride?: DogPosture | null,
): PetVisualReaction {
  const jarvisState = normalizeJarvisState(rawState)
  const base = STATE_MAP[jarvisState]
  return {
    jarvisState,
    ...base,
    posture: manualPostureOverride ?? base.posture,
  }
}

export function validatePetSkinManifest(raw: unknown): { valid: boolean; errors: string[]; manifest?: PetSkinManifest } {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['皮肤清单必须为 JSON 对象'] }
  }
  const obj = raw as Record<string, unknown>
  if (typeof obj.skinId !== 'string' || !obj.skinId.trim()) errors.push('缺少 skinId')
  if (obj.realisticNonAnthropomorphic !== true) errors.push('必须保持 realisticNonAnthropomorphic=true（禁止拟人化）')
  if (obj.clothesAllowed !== false) errors.push('必须保持 clothesAllowed=false（禁止穿衣或管家装扮）')
  if (typeof obj.coatColor !== 'string' || !obj.coatColor.trim()) errors.push('缺少 coatColor')
  if (errors.length > 0) {
    return { valid: false, errors }
  }
  return {
    valid: true,
    errors: [],
    manifest: {
      ...DEFAULT_PET_SKIN,
      ...(obj as Partial<PetSkinManifest>),
      clothesAllowed: false,
      realisticNonAnthropomorphic: true,
    },
  }
}
