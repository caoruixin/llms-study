import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AttemptRecord } from './data/types'

export type ProviderId = 'moonshot' | 'zhipu' | 'deepseek' | 'openai-compat'

export interface ProviderPreset {
  id: ProviderId
  label: string
  proxyPrefix: string
  chatPath: string // 代理前缀后的上游路径
  defaultModel: string
  supportsJsonMode: boolean
}

export const PROVIDERS: ProviderPreset[] = [
  {
    id: 'moonshot',
    label: 'Kimi (Moonshot)',
    proxyPrefix: '/api/moonshot',
    chatPath: '/v1/chat/completions',
    defaultModel: 'kimi-k3',
    supportsJsonMode: true,
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    proxyPrefix: '/api/zhipu',
    chatPath: '/api/paas/v4/chat/completions',
    // 2026-12-08：pricing.ts 的智谱行已换成 glm-5.4，这里暂不跟（默认模型会直接进用户的真实调用，
    // 而 zhipu 档的请求参数对 GLM-5.4 没有实测依据——官方文档称 5.4 的 thinking.type 只支持 enabled）。glm-5.3 官方仍在售。
    defaultModel: 'glm-5.3',
    supportsJsonMode: false,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    proxyPrefix: '/api/deepseek',
    chatPath: '/chat/completions',
    // 2026-12-16：v4-pro → deepseek-flash（官方新模型名，现指向 V4.1-Flash-1017；高峰价 $0.30/$1.20 vs Pro $1.32/$3.96），
    // 与论文陪读（src/data/paperPolicy.ts）拉齐。通用链路已在 llmClient 里显式关思考，两档请求参数一致。
    defaultModel: 'deepseek-flash',
    supportsJsonMode: true,
  },
  {
    id: 'openai-compat',
    label: 'OpenAI 兼容端点',
    proxyPrefix: '/api/openai-compat',
    chatPath: '/v1/chat/completions',
    // 2026-12-08：pricing.ts 的 OpenAI 行已换成 GPT-6 系列，这里暂不跟（默认模型会直接进用户的真实调用；
    // 官方文档称 gpt-6.1-terra 的工具调用需走 Responses API、gpt-6.2-sol 拒绝 reasoning effort=none，本端点未实测）。
    // gpt-5.6-terra 官方仍在售（$2/$12）。
    defaultModel: 'gpt-5.6-terra',
    supportsJsonMode: true,
  },
]

// 旧版残留清理：自带 key 已迁移到账号体系（加密存服务端、按登录态注入），
// 浏览器端不再保存任何 LLM key；老会话的 sessionStorage 残留在启动时抹掉
if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('llm-user-key')

interface SettingsState {
  provider: ProviderId
  model: string
  setProvider: (p: ProviderId) => void
  setModel: (m: string) => void
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      provider: 'deepseek',
      model: 'deepseek-flash',
      setProvider: (provider) =>
        set({ provider, model: PROVIDERS.find((p) => p.id === provider)?.defaultModel ?? '' }),
      setModel: (model) => set({ model }),
    }),
    {
      name: 'llm-infra-settings',
      partialize: (s) => ({ provider: s.provider, model: s.model }),
      // v1：默认档 deepseek-v4-flash → v4-pro；v2（2026-12-16）：v4-pro → deepseek-flash。
      // 老会话的 localStorage 不迁移就永远停在旧档
      version: 2,
      migrate: (persisted: unknown, version: number) => {
        const s = persisted as Partial<SettingsState> | undefined
        // 只改写「还停在旧默认值」的情况：v0 的 v4-flash（当时的默认）与 v1 的 v4-pro 都走到 deepseek-flash；
        // v1 起手填的 deepseek-v4-flash 属于显式选择，迁移无权覆盖
        const staleDefault = s?.model === 'deepseek-v4-pro' || (version < 1 && s?.model === 'deepseek-v4-flash')
        if (s?.provider === 'deepseek' && staleDefault) {
          return { ...s, model: 'deepseek-flash' } as SettingsState
        }
        return s as SettingsState
      },
    },
  ),
)

// /inference 全部面板共享的场景参数：切 tab 后模型、负载、SLO、Sizing 与成本口径不打架。
// 只在当前浏览器会话内保存，不持久化；客户 benchmark 信息不落 localStorage/IndexedDB。
export type QuantId = 'fp16' | 'fp8' | 'int4'

export interface InferenceSlo {
  ttftMs: number | null
  tpotMs: number | null
  e2eMs: number | null
  attainment: number | null // 0~1；必须由客户场景显式输入，不设通用默认值
}

export type SystemTpsSource = 'estimated' | 'manual'

type InferenceTpsContext = Pick<
  InferenceParamsState,
  'modelId' | 'gpuId' | 'quantId' | 'batch' | 'inputTokens' | 'outputTokens' | 'gpusPerCapacityUnit'
>

/** Identifies exactly which scenario a capacity-unit TPS value belongs to. */
export function inferenceTpsFingerprint(context: InferenceTpsContext): string {
  return JSON.stringify([
    context.modelId,
    context.gpuId,
    context.quantId,
    context.batch,
    context.inputTokens,
    context.outputTokens,
    context.gpusPerCapacityUnit,
  ])
}

export interface InferenceParamsState {
  modelId: string
  gpuId: string
  quantId: QuantId
  batch: number
  cacheRate: number // 前缀缓存命中率 0~0.95
  // 诊断用的预期前缀命中率 0~1：cacheRate 是估算假设，不能自动当成诊断预期；
  // 保持 null 直到用户显式设置，cache-hit-gap 规则才会启用
  expectedPrefixHitRate: number | null
  inputTokens: number
  outputTokens: number
  peakRps: number
  concurrency: number
  slo: InferenceSlo
  headroom: number // 容量余量 0~1
  spareUnits: number // N+1 默认 1
  gpusPerCapacityUnit: number
  gpusPerServer: number | null // 不隐藏猜拓扑；用户未给则 server/rack 结果 N/A
  serversPerRack: number | null
  gpuCount: number
  systemTps: number // 每个容量单元的系统输出 TPS
  systemTpsFingerprint: string | null
  systemTpsSource: SystemTpsSource | null
  utilization: number // 成本模型的有效利用率，不等于 GPU utilization 遥测
  hourlyCost: number // 当前 gpuCount 对应的整集群 $/h
  setModelId: (modelId: string) => void
  setGpuId: (gpuId: string) => void
  setQuantId: (quantId: QuantId) => void
  setBatch: (batch: number) => void
  setCacheRate: (cacheRate: number) => void
  setExpectedPrefixHitRate: (expectedPrefixHitRate: number | null) => void
  setInputTokens: (inputTokens: number) => void
  setOutputTokens: (outputTokens: number) => void
  setPeakRps: (peakRps: number) => void
  setConcurrency: (concurrency: number) => void
  setSlo: (slo: Partial<InferenceSlo>) => void
  setHeadroom: (headroom: number) => void
  setSpareUnits: (spareUnits: number) => void
  setGpusPerCapacityUnit: (gpusPerCapacityUnit: number) => void
  setGpusPerServer: (gpusPerServer: number | null) => void
  setServersPerRack: (serversPerRack: number | null) => void
  setGpuCount: (gpuCount: number) => void
  setSystemTps: (systemTps: number, source?: SystemTpsSource) => void
  setUtilization: (utilization: number) => void
  setHourlyCost: (hourlyCost: number) => void
}

const INITIAL_TPS_CONTEXT = {
  modelId: 'deepseek-v3',
  gpuId: 'h100',
  quantId: 'fp8' as QuantId,
  batch: 16,
  inputTokens: 16_000,
  outputTokens: 512,
  gpusPerCapacityUnit: 8,
}

const invalidateTps = { systemTpsFingerprint: null, systemTpsSource: null } as const

export const useInferenceParams = create<InferenceParamsState>()((set) => ({
  modelId: 'deepseek-v3',
  gpuId: 'h100',
  quantId: 'fp8',
  batch: 16,
  cacheRate: 0.7,
  expectedPrefixHitRate: null,
  inputTokens: 16_000,
  outputTokens: 512,
  peakRps: 20,
  concurrency: 32,
  slo: { ttftMs: null, tpotMs: null, e2eMs: null, attainment: null },
  headroom: 0.2,
  spareUnits: 1,
  gpusPerCapacityUnit: 8,
  gpusPerServer: null,
  serversPerRack: null,
  gpuCount: 8,
  systemTps: 5000,
  systemTpsFingerprint: inferenceTpsFingerprint(INITIAL_TPS_CONTEXT),
  systemTpsSource: 'manual',
  utilization: 0.4,
  hourlyCost: 27.2,
  setModelId: (modelId) => set({ modelId, ...invalidateTps }),
  setGpuId: (gpuId) => set({ gpuId, ...invalidateTps }),
  setQuantId: (quantId) => set({ quantId, ...invalidateTps }),
  setBatch: (batch) => set({ batch: Math.max(1, Math.round(batch)), ...invalidateTps }),
  setCacheRate: (cacheRate) => set({ cacheRate: Math.min(0.95, Math.max(0, cacheRate)) }),
  setExpectedPrefixHitRate: (expectedPrefixHitRate) =>
    set({
      expectedPrefixHitRate:
        expectedPrefixHitRate === null ? null : Math.min(1, Math.max(0, expectedPrefixHitRate)),
    }),
  setInputTokens: (inputTokens) => set({ inputTokens: Math.max(1, Math.round(inputTokens)), ...invalidateTps }),
  setOutputTokens: (outputTokens) => set({ outputTokens: Math.max(1, Math.round(outputTokens)), ...invalidateTps }),
  setPeakRps: (peakRps) => set({ peakRps: Math.max(0, peakRps) }),
  setConcurrency: (concurrency) => set({ concurrency: Math.max(1, Math.round(concurrency)) }),
  setSlo: (next) =>
    set((state) => ({
      slo: {
        ...state.slo,
        ...next,
        ttftMs:
          next.ttftMs === undefined
            ? state.slo.ttftMs
            : next.ttftMs === null
              ? null
              : Math.max(0, next.ttftMs),
        tpotMs:
          next.tpotMs === undefined
            ? state.slo.tpotMs
            : next.tpotMs === null
              ? null
              : Math.max(0, next.tpotMs),
        e2eMs:
          next.e2eMs === undefined
            ? state.slo.e2eMs
            : next.e2eMs === null
              ? null
              : Math.max(0, next.e2eMs),
        attainment:
          next.attainment === undefined
            ? state.slo.attainment
            : next.attainment === null
              ? null
              : Math.min(1, Math.max(0, next.attainment)),
      },
    })),
  setHeadroom: (headroom) => set({ headroom: Math.min(1, Math.max(0, headroom)) }),
  setSpareUnits: (spareUnits) => set({ spareUnits: Math.max(0, Math.round(spareUnits)) }),
  setGpusPerCapacityUnit: (gpusPerCapacityUnit) =>
    set({ gpusPerCapacityUnit: Math.max(1, Math.round(gpusPerCapacityUnit)), ...invalidateTps }),
  setGpusPerServer: (gpusPerServer) =>
    set({ gpusPerServer: gpusPerServer === null ? null : Math.max(1, Math.round(gpusPerServer)) }),
  setServersPerRack: (serversPerRack) =>
    set({ serversPerRack: serversPerRack === null ? null : Math.max(1, Math.round(serversPerRack)) }),
  setGpuCount: (gpuCount) => set({ gpuCount: Math.max(1, Math.round(gpuCount)) }),
  setSystemTps: (systemTps, source = 'manual') =>
    set((state) => ({
      systemTps: Math.max(1, systemTps),
      systemTpsFingerprint: inferenceTpsFingerprint(state),
      systemTpsSource: source,
    })),
  setUtilization: (utilization) => set({ utilization: Math.min(0.99, Math.max(0.01, utilization)) }),
  setHourlyCost: (hourlyCost) => set({ hourlyCost: Math.max(0, hourlyCost) }),
}))

// 新名称表达「场景」含义；保留 useInferenceParams 供现有面板与架构图谱无缝兼容。
export const useInferenceScenario = useInferenceParams

interface HistoryState {
  attempts: AttemptRecord[]
  addAttempt: (a: AttemptRecord) => void
  removeAttempt: (id: string) => void
  clearQuestion: (questionId: string) => void
  clear: () => void
}

// 每题只保留最近 N 次作答：attempts 持久化在 localStorage（含完整回答文本），不设上限会无界膨胀
const HISTORY_CAP_PER_QUESTION = 20

// 记录 id：优先 crypto.randomUUID，降级为时间戳+随机后缀（与 paperRepo 的 newId 同一惯例）。
// 纯毫秒时间戳同毫秒会撞车——既是按 id 删除的正确性隐患，也是 React key 冲突隐患。
export const newAttemptId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

export const useHistory = create<HistoryState>()(
  persist(
    (set) => ({
      attempts: [],
      addAttempt: (a) =>
        set((s) => {
          const next = [a, ...s.attempts] // 新的在前
          let kept = 0
          return {
            attempts: next.filter((x) => x.questionId !== a.questionId || ++kept <= HISTORY_CAP_PER_QUESTION),
          }
        }),
      removeAttempt: (id) => set((s) => ({ attempts: s.attempts.filter((x) => x.id !== id) })),
      clearQuestion: (questionId) =>
        set((s) => ({ attempts: s.attempts.filter((x) => x.questionId !== questionId) })),
      clear: () => set({ attempts: [] }),
    }),
    {
      name: 'llm-infra-history',
      version: 1, // v1：旧记录 id 为纯毫秒时间戳可能重复，迁移时对重复/缺失 id 重新生成
      migrate: (persisted: unknown) => {
        const s = persisted as { attempts?: AttemptRecord[] } | undefined
        const seen = new Set<string>()
        const attempts = (s?.attempts ?? []).map((a) => {
          if (!a.id || seen.has(a.id)) return { ...a, id: newAttemptId() }
          seen.add(a.id)
          return a
        })
        return { attempts } as HistoryState
      },
    },
  ),
)
