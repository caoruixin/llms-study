import { WEIGHT_REVISIONS } from './architectureRevisions'
import { MODELS } from './models'
import { TERMS } from './architectureTerms'
import { ARCHITECTURE_AXES, type ArchitectureChange, type ArchitectureModel, type AxisId, type BenchmarkEvidence, type MechanismId, type SourceRef, type TermId, type UnprofiledRelease } from './architectureTypes'
import { vendorOfFamily, type FamilyId } from './architectureVendors'
import { AXIS_DELTAS, MODEL_MAP_META, MODEL_STORIES } from './architectureStories'

// CATALOG_VERIFIED_ON is the date of the newest verification pass, not a claim about every entry: each profile
// carries its own `verifiedOn`. The 22 profiles of snapshot 2026-09-12.1 were NOT re-read afterwards and keep that date.
export const CATALOG_VERSION = '2026-12-07.1'
export const CATALOG_VERIFIED_ON = '2026-12-07'
const SNAPSHOT_2026_09_12 = '2026-09-12'
const hf = (repo: string) => `https://huggingface.co/${repo}`
type Authored = Omit<ArchitectureModel, 'verifiedOn' | 'changes' | 'vendor' | 'vendorId'> & { changes: ArchitectureChange[] }
const vendorFields = (family: FamilyId) => { const v = vendorOfFamily(family); return { vendorId: v.id, vendor: v.name } }
// Every verification pass gets its own authoring helpers, so a source or profile cannot silently inherit another pass's date.
const makeAuthoring = (verifiedOn: string) => ({
  verifiedOn,
  source: (url: string, title = 'Official model card', locator = 'Architecture / Model Overview / Evaluation Results', id = 'card'): SourceRef => ({ id, url, title, locator, verifiedOn }),
  fresh: (m: Authored): ArchitectureModel => ({ ...m, ...vendorFields(m.family), verifiedOn, changes: axes(m.changes) }),
})
// The sentences the authoring helpers put on EVERY model they build. They are generic reading hints, not facts about
// a model, so the UI shows the per-axis `readingHint` once instead and renders an implication only when it is
// model-specific (see `specificImplication`). The stored strings are unchanged.
const GENERIC = {
  undisclosed: '不根据同族名称推断配置。',
  dense: '权重存储与激活计算规模接近。',
  rope: '长上下文范围仍以各 checkpoint 的配置和验证为准。',
  rms: '沿深度传播表征；不代表跨层共享 KV。',
  decoder: 'Prefill 与 Decode 复用同一主干，计算组织方式不同。',
  input: 'Embedding 参数与每请求 KV Cache 分别记账。',
  mtp: '区分训练时的预测目标与推理时的 draft / verify 加速。',
  attention: '区分存储量、主 Attention 读取量和额外状态。',
  moe: 'Active parameters 不等于权重存储规模；还需考虑专家通信。',
} as const
export const GENERIC_IMPLICATIONS: ReadonlySet<string> = new Set(Object.values(GENERIC))
/** The implication of an axis when it says something about THIS model; `null` for the helper boilerplate. */
export function specificImplication(c: ArchitectureChange): string | null { return c.disclosed && !GENERIC_IMPLICATIONS.has(c.implication) ? c.implication : null }
function change(axis: AxisId, label: string, explanation: string, implication: string, terms: TermId[] = [], sourceIds = ['card']): ArchitectureChange {
  return { axis, label, explanation, implication, terms, sourceIds, disclosed: true }
}
const axes = (items: ArchitectureChange[]): ArchitectureChange[] => ARCHITECTURE_AXES.map(a => items.find(c => c.axis === a.id) ?? { axis: a.id, label: 'Not disclosed', explanation: '本次核验的官方资料未明确披露此项。', implication: GENERIC.undisclosed, terms: [], sourceIds: [], disclosed: false })
const dense = (label = 'Dense FFN') => change('ffn', label, '每 token 执行完整 Dense FFN。', GENERIC.dense)
const rope = () => change('position', 'RoPE', '以旋转形式编码 Q/K 的位置信息。', GENERIC.rope, ['rope'])
const rms = () => change('residual', 'Pre-Norm · RMSNorm', '在子层输入做 RMSNorm，并保留 residual connection。', GENERIC.rms)
const decoder = (description = 'Causal Decoder-only Transformer') => change('topology', 'Decoder-only', description, GENERIC.decoder)
const input = (vision = false) => change('input', vision ? 'Token Embedding + Vision Encoder' : 'Token Embedding', vision ? '视觉编码器将图像转换为模型可处理的表征。' : 'Token ID 查表得到输入表征。', GENERIC.input)
const mtp = (text = 'MTP 训练目标；推理是否启用草稿头取决于 Runtime。') => change('decoding', 'MTP · Multi-token Prediction', text, GENERIC.mtp, ['mtp'])
const evidence = (id: string, metric: string, value: number, unit: string, baseline: string, conditions: string, kind: BenchmarkEvidence['kind'] = 'model', baselineValue?: number, sourceId = 'card'): BenchmarkEvidence => ({ id, metric, value, unit, baseline, conditions, kind, baselineValue, sourceId, locator: `${metric} · Architecture / benchmark table` })
const topology = (items: [string, string, TermId?][]): ArchitectureModel['topology'] => items.map(([label, detail, term]) => ({ label, detail, term }))
const defaultTopology = (mechanisms: MechanismId[], moe: boolean): ArchitectureModel['topology'] => topology([
  ['Embedding', 'Token ID → hidden state'],
  [mechanisms.map(m => TERMS[m].short).join(' + ') || 'Attention', 'Causal sequence mixing', mechanisms[0]],
  [moe ? 'MoE' : 'FFN', moe ? 'Sparse expert routing' : 'Dense feed-forward', moe ? 'moe' : undefined],
  ['Residual → Repeat', '沿 Layer depth 传递表征'], ['LM Head', 'Next-token logits'],
])
const attention = (ids: MechanismId[], detail?: string) => change('attention', ids.map(x => TERMS[x].short).join(' + '), detail ?? ids.map(x => TERMS[x].explanation).join(' '), GENERIC.attention, ids)
const moe = (description: string) => change('ffn', 'MoE · Expert Routing', description, GENERIC.moe, ['moe'])
// Re-points a helper-built axis at the sources that actually back it (helpers default to the model card).
const cite = (c: ArchitectureChange, ...sourceIds: string[]): ArchitectureChange => ({ ...c, sourceIds })
// Marks terms that are this catalog's classification rather than a name the vendor uses for the model.
// The explanation must then disclose it (「本目录的分类」) and name the basis; a test enforces both directions.
const classify = (c: ArchitectureChange, ...classified: TermId[]): ArchitectureChange => ({ ...c, classified })
const { source, fresh } = makeAuthoring(SNAPSHOT_2026_09_12)
// One record per `src/data/models.ts` id: family, official weights repository, in-family predecessor and the eight axes.
// A MODELS id without an entry here is left out of the catalog (see LEGACY_UNMAPPED) instead of getting a guessed
// family or a `huggingface.co/undefined` link.
interface LegacyProfile { family: FamilyId; repo: string; predecessorId?: string; changes: ArchitectureChange[] }
const LEGACY: Record<string, LegacyProfile> = {
  'llama3-70b': { family: 'Llama', repo: 'meta-llama/Meta-Llama-3-70B', changes: [decoder(), input(), rope(), rms(), attention(['gqa'], '64 Query heads / 8 KV heads；Llama 3 初始版本为 8K context。'), dense('SwiGLU · Dense FFN'), change('decoding', 'Autoregressive LM Head', '单步预测下一 token。', 'Decode 为每个新 token 生成自身 Q/K/V，并追加 K/V。'), change('training', '15T+ training tokens', '官方披露使用超过 15T tokens 预训练。', '评测提升包含训练规模和数据影响。')] },
  'deepseek-v3': { family: 'DeepSeek', repo: 'deepseek-ai/DeepSeek-V3', changes: [decoder(), input(), rope(), rms(), attention(['mla'], '512D KV latent + 64D decoupled RoPE key；61 layers。'), moe('256 routed experts，top-8 + 1 shared expert；671B total / 37B active。'), mtp(), change('training', 'FP8 Mixed Precision', '采用 FP8 混合精度训练及 auxiliary-loss-free load balancing。', '训练精度与推理 KV 精度不是同一字段。')] },
  'deepseek-v32': { family: 'DeepSeek', repo: 'deepseek-ai/DeepSeek-V3.2-Exp', predecessorId: 'deepseek-v3', changes: [decoder(), input(), rope(), rms(), attention(['dsa', 'mla'], '在 MLA 上加入 Lightning Indexer，主 Attention 读取 top-2048 历史 token。'), moe('沿用 V3 系列 MoE 配置。'), mtp(), change('training', 'Sparse Attention adaptation', '此记录对应 V3.2-Exp checkpoint，验证稀疏 Attention。', '不将 Exp 与后续正式 V3.2 的评测混用。')] },
  'qwen3-235b': { family: 'Qwen', repo: 'Qwen/Qwen3-235B-A22B', changes: [decoder(), input(), rope(), rms(), attention(['gqa'], '64 Q heads / 4 KV heads，94 layers。'), moe('128 experts，top-8；235B total / 22B active。'), change('decoding', 'Thinking / Non-thinking', '同一模型支持不同推理模式。', '模式属于输出行为；不自动意味着 Attention 改变。')] },
  'qwen35-397b': { family: 'Qwen', repo: 'Qwen/Qwen3.5-397B-A17B', predecessorId: 'qwen3-235b', changes: [decoder('60-layer hybrid Decoder；3 GDN layers + 1 Gated Attention layer 重复。'), input(true), rope(), rms(), attention(['gdn', 'gqa'], 'GDN 固定递归状态与 full-attention KV 并存。'), moe('512 routed experts，top-10 + 1 shared；397B total / 17B active。'), mtp()] },
  'kimi-k2': { family: 'Kimi', repo: 'moonshotai/Kimi-K2-Instruct', changes: [decoder(), input(), rope(), rms(), attention(['mla']), moe('384 routed experts，top-8 + 1 shared；1.04T total / 32B active。'), change('training', 'MuonClip', 'Muon + QK clipping 控制训练稳定性。', '优化器收益须结合训练规模与数据评估。')] },
  'kimi-k3': { family: 'Kimi', repo: 'moonshotai/Kimi-K3', predecessorId: 'kimi-k2', changes: [change('topology', 'Hybrid Architecture · 93 layers', '69 KDA + 24 Gated MLA；不推断未披露的逐层排列。', '固定状态池与逐 token KV 池并存。', ['kda', 'mla']), input(true), change('position', 'KDA transition / MLA RoPE', 'KDA 与 MLA 使用不同的序列信息路径。', '不把整模型所有层视为同一位置编码配置。', ['kda', 'rope']), attention(['kda', 'mla']), change('residual', 'AttnRes · Attention Residuals', '沿 Layer depth 选择聚合较早层的表征。', '纵向信息流与 token 时间轴上的 Attention 分开观察。', ['attnres']), moe('Stable LatentMoE：896 routed experts，top-16 + 2 shared；104B active。'), change('training', 'MXFP4 / MXFP8 · QAT', '官方配置为 MXFP4 weights / MXFP8 activations。', '量化感知训练不等同于任意 Runtime 的实际存储布局。')] },
  'glm-45': { family: 'GLM', repo: 'zai-org/GLM-4.5', changes: [decoder(), input(), rope(), rms(), attention(['gqa']), moe('355B total / 32B active；ARC：Agentic, Reasoning, Coding。')] },
  'glm-5': { family: 'GLM', repo: 'zai-org/GLM-5', predecessorId: 'glm-45', changes: [decoder(), input(), rope(), rms(), attention(['dsa'], '采用 DeepSeek Sparse Attention 路线。'), moe('744B total / 40B active。'), mtp()] },
  'glm-52': { family: 'GLM', repo: 'zai-org/GLM-5.2', predecessorId: 'glm-5', changes: [decoder(), input(), rope(), rms(), attention(['dsa'], 'DSA + IndexShare：跨层复用 indexer 相关计算；主 KV 仍需保存。'), moe('HF checkpoint 标注 753B params；backbone / activated 参数未单独披露。'), mtp()] },
  'deepseek-v4-pro': { family: 'DeepSeek', repo: 'deepseek-ai/DeepSeek-V4-Pro', predecessorId: 'deepseek-v32', changes: [decoder('CSA / HCA 与局部窗口构成混合 Attention 栈。'), input(), rope(), attention(['csa', 'hca', 'swa']), change('residual', 'mHC · Hyper-Connections', '对多条 residual streams 的混合施加流形约束。', '改善深层信号传播；不等同于 token KV 压缩。', ['mhc']), moe('Pro：1.6T / 49B active；Flash：284B / 13B active。'), mtp(), change('training', 'Muon · FP4 + FP8', 'MoE expert weights 使用 FP4，大部分其他参数使用 FP8。', '需要对应精度的推理 kernel；不把训练和缓存字节混算。')] },
}
/** MODELS ids that have no LEGACY entry. They are excluded from the catalog; a test requires this list to be empty. */
export const LEGACY_UNMAPPED: string[] = MODELS.filter(m => !LEGACY[m.id]).map(m => m.id)
const legacy: ArchitectureModel[] = MODELS.filter(m => LEGACY[m.id]).map(m => {
  const profile = LEGACY[m.id]
  const changes = axes(profile.changes)
  const mechanisms = (changes.find(c => c.axis === 'attention')?.terms ?? []) as MechanismId[]
  const result: ArchitectureModel = { id: m.id, legacyModelId: m.id, family: profile.family, name: m.name, ...vendorFields(profile.family), released: m.asOf, verifiedOn: SNAPSHOT_2026_09_12,
    weightsUrl: hf(profile.repo), license: m.license, parameters: { backboneB: m.totalParamsB, activeB: m.activeParamsB },
    context: m.id === 'llama3-70b' ? '8K' : m.contextK >= 1000 ? '1M' : `${m.contextK}K`, predecessorId: profile.predecessorId, mechanisms,
    summary: changes.filter(c => c.disclosed && ['attention', 'residual', 'ffn'].includes(c.axis)).map(c => c.label).join(' · '), changes, evidence: [], sources: [source(hf(profile.repo))], topology: defaultTopology(mechanisms, m.totalParamsB !== m.activeParamsB),
  }
  if (m.id === 'glm-52') result.parameters = { backboneB: null, activeB: null, note: 'HF checkpoint 标注 753B params；backbone / activated 未单独披露，不沿用 GLM-5 的 40B 作为已核验数字。' }
  if (m.id === 'deepseek-v32') { result.name = 'DeepSeek-V3.2-Exp'; result.released = '2025-09-29'; result.summary = 'MLA + Lightning Indexer：先筛选，再读取；主缓存与索引开销分别记账。' }
  if (m.id === 'llama3-70b') { result.released = '2024-04-18'; result.summary = 'GQA / RoPE / RMSNorm / SwiGLU：现代 Dense Decoder 的历史基线。' }
  if (m.id === 'deepseek-v3') {
    result.license = 'DeepSeek License Agreement v1.0 (weights)'; result.sources.push(source(hf('deepseek-ai/DeepSeek-V3/blob/main/LICENSE-MODEL'), 'Model weights license', 'LICENSE-MODEL; code uses a separate MIT license', 'license'))
    result.summary = 'MLA + MoE + MTP：压缩 KV、稀疏激活专家，并引入多 token 训练目标。'
    result.evidence = [evidence('kv', 'Cached dimensions / token / layer', 576, 'elements', '完整逐头 K/V', '512 latent + 64 RoPE；是架构存储维度，不是整服务显存。', 'architecture')]
  }
  if (m.id === 'deepseek-v4-pro') {
    result.released = '2026-04-24'; result.sources.push(source('https://deepseek.com/en/news/v4-preview/', 'Initial open-weight release', 'News date: April 24, 2026', 'release')); result.name = 'DeepSeek-V4 · Pro / Flash'; result.summary = 'CSA / HCA 压缩时间轴上的历史，mHC 改造深度方向的信息流。'
    result.variants = ['Pro · 1.6T backbone / 49B active', 'Flash · 284B backbone / 13B active']
    result.sources.push(source(hf('deepseek-ai/DeepSeek-V4-Flash'), 'Official Flash model card', 'Introduction / Model Downloads', 'flash'))
    result.evidence = [evidence('kv', 'KV Cache vs V3.2', 10, '% of baseline', 'DeepSeek-V3.2', 'V4-Pro；1M context；官方架构对比，非本站测量。', 'architecture', 100, 'flash'), evidence('flops', 'Single-token inference FLOPs', 27, '% of baseline', 'DeepSeek-V3.2', 'V4-Pro；1M context；不能作为端到端 TPS 比例。', 'architecture', 100, 'flash')]
  }
  if (m.id === 'kimi-k3') {
    result.released = '2026-07-27'; result.license = 'Kimi K3 License'; result.context = '1,048,576 tokens'; result.summary = 'KDA fixed state + Gated MLA KV；AttnRes 沿层深度选择性聚合。'
    result.evidence = [evidence('scaling', 'Overall scaling efficiency', 2.5, '×', 'Kimi K2', 'KDA + AttnRes + Stable LatentMoE 的综合收益；不能单项归因。', 'model')]
    result.topology = topology([['MoonViT-V2 + Embedding', 'Native multimodality'], ['69 KDA + 24 Gated MLA', '固定状态 + 增长的 latent KV', 'kda'], ['AttnRes', '沿深度聚合表征', 'attnres'], ['Stable LatentMoE', '16 / 896 routed + 2 shared', 'moe'], ['LM Head', 'Autoregressive output']])
  }
  return result
})

const modern: ArchitectureModel[] = [
  fresh({ id: 'deepseek-v41-flash', family: 'DeepSeek', name: 'DeepSeek-V4.1-Flash', released: '2026-09-10', weightsUrl: hf('deepseek-ai/DeepSeek-V4.1-Flash'), license: 'MIT', predecessorId: 'deepseek-v4-pro',
    parameters: { backboneB: 552, activeB: null, prefillActiveB: 8, decodeActiveB: 16, lookupB: 196, note: '552B 为 backbone；Engram 单独列示，不将不同口径机械相加为完整 checkpoint 参数。' }, context: '1M', mechanisms: ['csa2', 'swa'],
    summary: 'CED + Shared Global KV：把 KV 优化从层内压缩推进到跨层共享，并拆分 Prefill / Decode 的计算路径。',
    changes: [change('topology', 'CED · Causal Encoder-Decoder', '20-layer causal encoder + 20-layer decoder；Encoder 最终状态生成 Decoder 共享的 Global KV。', 'Prefill 8B active / Decode 16B active，阶段计算预算分别观察。', ['ced', 'kv-sharing']),
      change('input', 'DeepSeek-ViT + Engram', '原生视觉输入；196B Engram conditional memory 提供 token-based lookup。', 'Lookup parameters 与逐请求缓存分开；整体 checkpoint 不只包含 backbone。', ['engram']),
      change('position', 'Decoupled RoPE / 2D-RoPE', '语言 Attention 与视觉编码器的位置信息路径分开。', '2D-RoPE 属于 Vision Encoder，不能套用为语言层维度。', ['rope']),
      attention(['csa2', 'swa'], 'Full / Reindex / Reuse 层模式共享 KV / Indexer K / Top-K；SWA Bounded Replay 恢复最近窗口。'),
      change('residual', 'Single-Pass mHC', '修订 residual-stream mixing，并提供 Mega-mHC kernel。', '架构收益和 fused kernel 效率需要分别理解。', ['mhc']), moe('384 routed experts，top-6 + 1 shared。'),
      change('decoding', 'DSpark · Draft / Verify', '半自回归草稿生成，按置信度调度验证。', '加速取决于接受率与验证成本，不能直接从 active parameters 推断 TPS。', ['dspark']),
      change('training', 'FP4 Global KV · 45T tokens', 'Global KV 使用 E2M1 FP4，每 16 channels 一份 E4M3 scale；45T 多模态预训练。', '官方 890 B/token 指 Global KV，不包含完整服务工作集。')],
    evidence: [evidence('kv', 'Global KV / token', 890, 'bytes', '约为 V4-Flash 的 1/4', 'FP4 main KV + scale；不包括 SWA、索引元数据、draft buffer 与运行时开销。', 'architecture'), evidence('persistent', 'Persistent KV footprint', 12.5, '% of baseline', 'DeepSeek-V4-Flash', '官方约 1/8；SWA Bounded Replay 避免将全部 SWA KV 持久化到 SSD。', 'architecture', 100), evidence('deepswe', 'DeepSWE v1.1 · Resolved', 74.2, '%', 'V4-Flash', '官方 Instruct 对比；mini-SWE harness；effort=100，1M context，temperature=1，top_p=.95。', 'model', 54.4)],
    sources: [source(hf('deepseek-ai/DeepSeek-V4.1-Flash')), source(hf('deepseek-ai/DeepSeek-V4.1-Flash/blob/main/DeepSeek_V41_Tech_Report.pdf'), 'Technical report', 'CED / CSA2 / SWA Bounded Replay', 'paper')],
    topology: topology([['Text / Image', 'Embedding + DeepSeek-ViT'], ['Causal Encoder ×20', 'Prefill active 8B', 'ced'], ['Shared Global KV', 'Project once → share across Decoder layers', 'kv-sharing'], ['Causal Decoder ×20', 'CSA2 + SWA + Single-Pass mHC', 'csa2'], ['DSpark + LM Head', 'Draft → Verify → Autoregressive output', 'dspark']]),
  }),
  fresh({ id: 'qwen38-flash-next', family: 'Qwen', name: 'Qwen3.8-Flash-Next', released: '2026-08', weightsUrl: hf('Qwen/Qwen3.8-Flash-Next'), license: 'Qwen Community License 1.0', predecessorId: 'qwen35-397b',
    parameters: { backboneB: 125, activeB: 6, lookupB: 51, predictionHeadB: 4, note: '按官方 Language Model 口径分列；Vision Encoder 与存储精度另见模型卡。' }, context: '262,144 native → 1M extended', mechanisms: ['gdn', 'qsa'],
    summary: 'GDN + QSA / GR / N-gram Embedding：同时改造时间记忆、纵向信息流和查表容量。',
    changes: [change('topology', '12 × (3 GDN + 1 QSA)', '48 layers：36 GDN + 12 QSA，交替连接 MoE。', '多数层维护固定状态，少数层读取稀疏历史。', ['gdn', 'qsa']),
      change('input', 'N-gram Embedding · 51B', 'Layer 2 加入 bigram / trigram 查表嵌入，参数可在 Host Memory 中预取。', '增加 lookup memory 与 Host→GPU 数据路径，而不是逐请求 KV。', ['ngram']),
      change('position', 'Partial RoPE · QSA', 'QSA head_dim=256，其中 rotary dimension=64。', 'RoPE 维度属于 QSA 分支，不直接套用 GDN state。', ['rope']),
      attention(['gdn', 'qsa'], 'QSA：24 Q / 2 KV heads；512 micro-blocks，即 2048 token budget。'),
      change('residual', 'GR · 4 Residual Streams', '逐元素 Read gate 从 4 路 residual streams 读取；逐分支 Write gate 写回。', 'GR 沿深度传递，GDN / QSA 沿 token 时间轴混合。', ['gr']), moe('512 routed experts，top-10 + 1 shared。'), mtp('额外 4B MTP；1 layer，采用 multi-step 训练。'),
      change('training', 'Muon + AdamW', '不同权重类别使用不同优化器；训练配方与架构一起评估。', '不能把综合训练效率提升全部归因于 QSA。')],
    evidence: [evidence('train', 'Training FLOPs', 11.1, '% of baseline', '397B-A17B predecessor', '论文约 1/9；约 1/3 activated parameters 与 1/3 training tokens，14 项预训练评测；综合比较。', 'model', 100, 'paper'), evidence('deepswe', 'DeepSWE 1.1', 58.7, '%', 'Qwen3.8-27B', 'Claude Code 与 mini-SWE 两种 harness 取较高分；256K context，temperature=1，top_p=.95。', 'model', 42.2)],
    sources: [source(hf('Qwen/Qwen3.8-Flash-Next')), source('https://arxiv.org/abs/2608.30320', 'Architecture technical report', 'Abstract / Architecture / Ablations', 'paper')],
    topology: topology([['Embedding + Vision', 'Text / Image → hidden state'], ['N-gram Lookup', 'Layer 2 · 51B table', 'ngram'], ['GR Read → GDN / QSA', '4 streams · 36 GDN + 12 QSA', 'gr'], ['MoE → GR Write', '10 routed + 1 shared', 'moe'], ['LM Head + MTP', '125B backbone + 4B MTP', 'mtp']]),
  }),
  fresh({ id: 'glm-53', family: 'GLM', name: 'GLM-5.3', released: '2026-08', weightsUrl: hf('zai-org/GLM-5.3'), license: 'GLM-5.3 License', predecessorId: 'glm-52', parameters: { backboneB: null, activeB: null, note: '沿用 GLM-5.2 base model；HF checkpoint 标注 753B params，backbone / active 未单列；默认 FP8。' }, context: '1M', mechanisms: ['dsa'],
    summary: 'Same base, stronger post-training：架构继承 GLM-5.2，主要变化是 Coding 与长任务能力。',
    changes: [decoder('沿用 GLM-5.2 base model；78 layers，来自官方 config。'), input(), rope(), rms(), change('attention', 'DSA + IndexShare · inherited', '复用 GLM-5.2 的 Sparse Attention 架构。', '本次模型能力提升不能归因于新的 Attention。', ['dsa', 'indexer']), moe('沿用基座；config：256 routed experts / top-8。'), mtp(), change('training', 'Post-training · Native FP8 checkpoint', '官方明确所有增益来自 post-training；默认权重为 FP8，BF16 单独发布。', '保持架构差异与能力差异两个观察维度。')],
    evidence: [evidence('deepswe', 'DeepSWE v1.1', 66.9, '%', 'GLM-5.2', '官方表；mini-swe-agent，temperature=.95，top_p=1，400K context，6h timeout。', 'model', 46.2)],
    sources: [source(hf('zai-org/GLM-5.3')), source(hf('zai-org/GLM-5.3/blob/main/config.json'), 'Official configuration', 'num_hidden_layers / n_routed_experts', 'config')], topology: defaultTopology(['dsa'], true),
  }),
  fresh({ id: 'glm-53-flash', family: 'GLM', name: 'GLM-5.3-Flash', released: '2026-08', weightsUrl: hf('zai-org/GLM-5.3-Flash'), license: 'MIT', predecessorId: 'glm-53', parameters: { backboneB: 320, activeB: 18 }, context: '1M', mechanisms: ['dsa'],
    summary: 'New base + Hybrid Attention：Linear Attention 与 Sparse Attention 并存，mHC 改善深度信息流。',
    changes: [change('topology', 'Hybrid Architecture · 45 layers', '官方 config：34 linear_attention + 11 deepseek_sparse_attention layers。', '需要按不同层类型分别管理请求状态。', ['state', 'dsa'], ['card', 'config']), input(true), change('position', 'RoPE · Sparse branch', '稀疏分支保留位置编码；不同分支的配置分别读取。', '不把整栈视为普通全 Attention。', ['rope'], ['config']),
      change('attention', 'Linear Attention + DSA', '以线性状态层配合 sparse-attention 历史检索；官方博客另介绍 IndexPool。', '固定状态与逐 token KV 分开记账；不从名称推断线性层的精确 recurrence。', ['state', 'dsa', 'indexer']),
      change('residual', 'mHC', '重新设计 base model，加入 Manifold-Constrained Hyper-Connections。', '与 GLM-5.3 的 post-training 更新属于不同性质的变化。', ['mhc']), moe('320B total / 18B active；config：288 routed experts / top-8。'),
      change('decoding', 'Autoregressive · Thinking Effort', '支持 low / high / max reasoning effort；由请求控制。', '不同 effort 的评测不能直接混比。'), change('training', '30T Multimodal Pre-training', '新基座使用 30T-token multimodal corpus。', '整模型收益同时包含新架构、数据与训练配方。')],
    evidence: [evidence('kv', 'KV Cache reduction', 4.4, '× smaller', 'GLM-5.3', '官方博客的架构平均比较；未提供统一硬件和负载，不能解释为本站端到端加速。', 'architecture', undefined, 'blog'), evidence('compute', 'Attention compute reduction', 3, '× less', 'GLM-5.3', '仅 Attention compute；不等于整模型 FLOPs 或请求吞吐。', 'architecture', undefined, 'blog')],
    sources: [source(hf('zai-org/GLM-5.3-Flash')), source(hf('zai-org/GLM-5.3-Flash/blob/main/config.json'), 'Official configuration', 'text_config.layer_types / num_hidden_layers', 'config'), source('https://autoclaw.z.ai/blog/model/glm-5.3-flash/', 'Official release / evaluation', 'Architecture for Extreme Efficiency', 'blog')],
    topology: topology([['Vision + Embedding', 'Native multimodal inputs'], ['Linear + Sparse Attention', '34 linear / 11 sparse layers', 'dsa'], ['mHC', 'Residual stream mixing', 'mhc'], ['MoE', '18B activated', 'moe'], ['LM Head', 'Autoregressive output']]),
  }),
  fresh({ id: 'minimax-m3', family: 'MiniMax', name: 'MiniMax M3', released: '2026-06-01', weightsUrl: hf('MiniMaxAI/MiniMax-M3'), license: 'MiniMax Community License', parameters: { backboneB: 428, activeB: 23 }, context: '1M', mechanisms: ['msa'],
    summary: 'MSA · Block-level retrieval：聚焦百万上下文的稀疏读取，支持原生多模态与长程 Agent 任务。',
    changes: [decoder('Native multimodal MoE language model，支持 1M context。'), input(true), attention(['msa']), moe('约 428B total / 23B active；具体专家配置以 checkpoint 为准。'), change('decoding', 'Autoregressive Generation', '逐 token 输出；官方提供多种 Runtime 部署入口。', '9× / 15× 结果具有各自阶段和比较条件。')],
    evidence: [evidence('prefill', 'Prefill speedup', 9, '×', 'MiniMax M2', '1M context；官方整体比较，模型卡未列出统一硬件／并发，不与其他模型的 kernel speedup 横比。'), evidence('decode', 'Decode speedup', 15, '×', 'MiniMax M2', '1M context；官方整体比较；不能仅归因于 MSA 单一模块。')],
    sources: [source(hf('MiniMaxAI/MiniMax-M3')), source('https://github.com/MiniMax-AI/MSA', 'MSA reference implementation', 'README / Sparse Attention operator', 'msa')], topology: defaultTopology(['msa'], true),
  }),
  fresh({ id: 'nemotron-3-super', family: 'Nemotron', name: 'Nemotron 3 Super · 120B-A12B', released: '2026-03-11', weightsUrl: hf('nvidia/NVIDIA-Nemotron-3-Super-120B-A12B-BF16'), license: 'NVIDIA Nemotron Open Model License', parameters: { backboneB: 120, activeB: 12, note: '采用官方模型卡四舍五入口径；技术报告的含／不含 Embedding 口径另列。' }, context: '1M', mechanisms: ['gqa'],
    summary: 'Mamba-2 + Attention + LatentMoE：SSM hybrid 路线，状态更新不是 GDN / KDA 的 delta rule。',
    changes: [change('topology', 'Mamba-2 / Attention Hybrid', '交错使用 Mamba-2、MoE 和选择性的 Attention layers。', 'SSM state 与 Attention KV 需要分别管理。', ['ssm', 'gqa']), input(), change('attention', 'Mamba-2 State + GQA', 'SSM 更新状态，选择性的 GQA 层读取全局历史。', '本实验室只对 GQA 分支提供数值演示；不将 Mamba 替换成 KDA。', ['ssm', 'gqa']), moe('LatentMoE：在较低维度的 latent 空间执行专家计算。'), mtp('原生 MTP head；MTPv2 为额外发布的更新 checkpoint。'), change('training', 'NVFP4 Pre-training', '采用 NVFP4 预训练，发布 BF16 / NVFP4 等 checkpoint。', '训练精度与下载权重 dtype 分开理解。')],
    evidence: [evidence('gpqa', 'GPQA · no tools', 79.23, '%', '官方独立报告值', 'NeMo Evaluator / NeMo Skills；temperature=1，top_p=.95；不是与本目录其他模型的同批测试。')],
    sources: [source(hf('nvidia/NVIDIA-Nemotron-3-Super-120B-A12B-BF16'), 'Official model card', 'Quick summary / Benchmarks / Architecture')],
    topology: topology([['Embedding', 'Text input'], ['Mamba-2', 'SSM recurrence ≠ delta rule', 'ssm'], ['Selected GQA layers', 'Global historical retrieval', 'gqa'], ['LatentMoE', 'Sparse expert computation', 'moe'], ['LM Head + MTP', 'Native speculative decoding', 'mtp']]),
  }),
  ...([{ id: 'gemma4-31b', name: 'Gemma 4 · 31B Dense', size: 30.7, active: 30.7, kind: 'dense', released: '2026-04', score: 85.2 },
    { id: 'gemma4-26b', name: 'Gemma 4 · 26B-A4B MoE', size: 25.2, active: 3.8, kind: 'moe', released: '2026-04', score: 82.6 },
    { id: 'gemma4-12b', name: 'Gemma 4 · 12B Unified', size: 11.95, active: 11.95, kind: 'unified', released: '2026-06-03', score: 77.2 }] as const).map(g => fresh({
      id: g.id, family: 'Gemma', name: g.name, released: g.released,
      weightsUrl: hf(g.kind === 'moe' ? 'google/gemma-4-26B-A4B-it' : g.kind === 'unified' ? 'google/gemma-4-12B-it' : 'google/gemma-4-31B-it'), license: 'Apache 2.0',
      parameters: { backboneB: g.size, activeB: g.active, note: '官方 Total Parameters 口径；Vision Encoder 的独立规格见来源表。' }, context: '256K', mechanisms: ['swa', 'gqa'],
      summary: g.kind === 'unified' ? 'Encoder-free multimodality：原始 image patches / audio 经轻量投影直接进入同一 Decoder。' : 'Local / Global Attention：SWA 与 Global Attention 交替；全局层采用 unified K/V 与 p-RoPE。',
      changes: [decoder(g.kind === 'unified' ? '48 layers；Encoder-free multimodal Decoder。' : g.kind === 'moe' ? '30-layer MoE Decoder。' : '60-layer Dense Decoder。'),
        change('input', g.kind === 'unified' ? 'Encoder-free · Linear Projection' : 'Token Embedding + Vision Encoder', g.kind === 'unified' ? 'Image patches 与 audio waveforms 经轻量线性投影进入 LLM；不使用独立视觉／音频编码器。' : '独立 Vision Encoder 为图像生成表征；文本采用 Token Embedding。', '同一模型家族的输入拓扑不同，不能合并成仅参数量不同的变体。'),
        change('position', 'p-RoPE · Proportional RoPE', 'Global layers 使用 p-RoPE；local / global 分支分别配置。', '普通 RoPE 示意不代表此模型的全部频率配置。', ['rope']),
        change('attention', 'SWA + Global Attention · Unified K/V', 'Local window=1024；最终层为 global；global layers 统一 Key / Value。', 'GQA 演示仅解释头共享；Unified K/V 是额外的参数／缓存设计。', ['swa', 'gqa']),
        g.kind === 'moe' ? moe('128 experts，8 active + 1 shared；官方 25.2B total / 3.8B active。') : dense(),
        change('decoding', 'Autoregressive · Thinking', 'Instruction-tuned checkpoint 支持 thinking 与 function calling。', '对比时保留 thinking 条件；不单独归因于 SWA。')],
      evidence: [evidence('mmlu', 'MMLU Pro', g.score, '%', 'Gemma 3 27B · no think', '官方 instruction-tuned 表；Gemma 3 baseline 为 no think，属于整模型结果，非同算力消融。', 'model', 67.6)],
      sources: [source('https://ai.google.dev/gemma/docs/core/model_card_4', 'Official Gemma 4 model card', 'Model Architecture / Dense Models / MoE / Benchmark Results')],
      topology: topology([[g.kind === 'unified' ? 'Raw image / audio → Linear' : 'Vision + Embedding', g.kind === 'unified' ? 'Encoder-free input' : 'Modality-specific encoding'], ['SWA ↔ Global', '1024 local window · final global', 'swa'], [g.kind === 'moe' ? 'MoE' : 'Dense FFN', g.kind === 'moe' ? '8 / 128 + 1 shared' : `${g.size}B total`, g.kind === 'moe' ? 'moe' : undefined], ['LM Head', 'Autoregressive output']]),
  })),
  fresh({ id: 'mistral-small-4', family: 'Mistral', name: 'Mistral Small 4 · 119B-A6.5B', released: '2026-03-16', weightsUrl: hf('mistralai/Mistral-Small-4-119B-2603'), license: 'Apache 2.0', parameters: { backboneB: 119, activeB: 6.5 }, context: '256K · model-card supported range', mechanisms: ['mla'],
    summary: 'MLA + sparse MoE：统一 Instruct / Reasoning / Coding，并提供独立 EAGLE draft head。',
    changes: [decoder('36 layers；官方 config 的 model_type=mistral4。'), input(true), rope(), attention(['mla'], '官方 config：kv_lora_rank=256；使用低秩 KV 路径。'), moe('128 experts / 4 active；119B total / 6.5B activated。'), change('decoding', 'EAGLE · Speculative Decoding', '另行发布训练好的 EAGLE head，可在支持的 Runtime 中启用。', 'Draft head 是附加组件，不假设所有部署默认启用。'), change('training', 'NVFP4 checkpoint', '另行发布 NVFP4 权重版本。', '这是 checkpoint 精度选项，不推断全部预训练精度。')],
    evidence: [evidence('latency', 'End-to-end completion time reduction', 40, '%', 'Mistral Small 3', '官方 latency-optimized setup；模型卡未完整列出硬件／负载。不能与 throughput-optimized setup 合并。', 'runtime'), evidence('rps', 'Requests per second', 3, '×', 'Mistral Small 3', '官方 throughput-optimized setup；RPS 不等于单用户 output tok/s。', 'runtime')],
    sources: [source(hf('mistralai/Mistral-Small-4-119B-2603')), source(hf('mistralai/Mistral-Small-4-119B-2603/blob/main/config.json'), 'Official configuration', 'text_config / kv_lora_rank', 'config')], topology: defaultTopology(['mla'], true),
  }),
  fresh({ id: 'mistral-medium-35', family: 'Mistral', name: 'Mistral Medium 3.5 · 128B', released: '2026-04-28', weightsUrl: hf('mistralai/Mistral-Medium-3.5-128B'), license: 'Modified MIT', parameters: { backboneB: 128, activeB: 128 }, context: '256K', mechanisms: ['gqa'],
    summary: 'Dense 128B merged model：统一 Instruct / Reasoning / Coding；GQA 主干配合可选 EAGLE。',
    changes: [decoder('官方 config：88-layer Dense Decoder，hidden_size=12288。'), input(true), rope(), change('attention', 'GQA · 96 Q / 8 KV', '官方 text_config 披露 96 attention heads / 8 KV heads。', '此处是头共享路线，与 Small 4 的 MLA 路线不同。', ['gqa'], ['config']), dense(), change('decoding', 'EAGLE · Optional Draft Head', '独立发布 EAGLE checkpoint。', '请求的 reasoning effort 与是否使用 draft head 是两个设置。'), change('training', 'Merged capabilities', '官方定位为首个旗舰 merged model；统一指令、推理和编码能力。', '模型合并细节未在模型卡展开，不推断具体训练算法。')],
    evidence: [evidence('swe', 'SWE-bench Verified', 77.6, '%', '官方独立报告值', '官方 Agentic benchmark；当前文字未完整披露 harness / 硬件，保留原始评测入口。')],
    sources: [source(hf('mistralai/Mistral-Medium-3.5-128B')), source(hf('mistralai/Mistral-Medium-3.5-128B/blob/main/config.json'), 'Official configuration', 'text_config / num_attention_heads / num_key_value_heads', 'config')], topology: defaultTopology(['gqa'], false),
  }),
]
// ── Verification pass 2026-12-07 ────────────────────────────────────────────────────────────────────────────────
// Every fact below was read from the official repository at the revision pinned in architectureRevisions.ts
// (README / config.json / LICENSE / reference code), or from the official page cited next to it. Secondary reporting
// was used only to find candidates. Where a mechanism name is not the vendor's own wording for that model, the axis
// leads with the vendor's wording and marks the taxonomy term with classify(), stating the basis. `source` / `fresh` are shadowed on purpose so these entries cannot pick up the 2026-09-12 date.
const additions: ArchitectureModel[] = (({ source, fresh }) => [
  fresh({ id: 'deepseek-v41-flash-1017', family: 'DeepSeek', name: 'DeepSeek-V4.1-Flash-1017', released: '2026-10-17', weightsUrl: hf('deepseek-ai/DeepSeek-V4.1-Flash-1017'), license: 'MIT', predecessorId: 'deepseek-v41-flash',
    parameters: { backboneB: null, activeB: null, note: '本模型卡未列参数量。config.json 与 DeepSeek-V4.1-Flash 的核验版本逐字节相同，参数口径见前代条目；此处不重复填写未在本卡出现的数字。' }, context: '1M', mechanisms: ['csa2', 'swa'],
    summary: 'Same architecture, minor update：config 与 V4.1-Flash 完全相同；提升来自后续训练，任务耗时与输出长度同时下降。',
    changes: [classify(cite(change('topology', 'Minor update · same 40-layer stack', '模型卡：a minor update to DeepSeek-V4.1-Flash；config.json 与前代核验版本（dba1be0a）逐字节相同，40 layers。CED 是本目录的分类，1017 的模型卡没有重述这个名称：依据是上述 config 一致性，以及前代模型卡的 “adopts a Causal Encoder-Decoder (CED) architecture”。', '架构差异为零；与前代的差别在权重，不在结构。', ['ced']), 'card', 'config', 'predecessor', 'predecessor-config'), 'ced'),
      cite(change('input', 'Vision Encoder + Engram · inherited', '本仓库参考实现说明：vision encoder and aligner、engram n-gram lookups；config：vision_config 32 layers，engram_layer_ids=[1, 14]，engram_max_ngram_size=4。前代模型卡称该视觉编码器为 DeepSeek-ViT。', 'Lookup 参数量未在本卡重新列出；它与逐请求缓存是不同的存储对象。', ['engram']), 'inference', 'config', 'predecessor'),
      cite(change('position', 'Decoupled RoPE · YaRN', 'config：qk_rope_head_dim=64，rope_type=yarn（factor 16）；Vision Encoder 另有独立的 rope_theta。', '语言层与视觉编码器的位置信息路径分开读取。', ['rope']), 'config'),
      classify(cite(change('attention', 'Sliding-window + compressed sparse attention · inherited', '本仓库参考实现说明：“sliding-window plus compressed sparse attention with its two-level indexer”；config：sliding_window=128，index_topk=512。CSA2 这一代际名称是本目录的分类，不是 1017 模型卡或 config 的用语：依据是 config.json 与 DeepSeek-V4.1-Flash@dba1be0a 逐字节相同（含 kv_source_layer_ids、index_source_layer_ids、candidate_*），而前代模型卡写明 “DeepSeek-V4.1-Flash uses CSA2”。', '本次能力提升不能归因于新的 Attention。', ['csa2', 'swa']), 'inference', 'config', 'predecessor', 'predecessor-config'), 'csa2'),
      cite(change('residual', 'Hyper-Connections (mHC) · inherited', '本仓库参考实现说明列出 Hyper-Connections；config：hc_mult=4，hc_sinkhorn_iters=20，与前代相同。前代模型卡称之为 Single-Pass mHC。', '纵向信息流未变。', ['mhc']), 'inference', 'config', 'predecessor'), cite(moe('config：384 routed experts，top-6 + 1 shared；与前代相同。'), 'config'),
      cite(change('decoding', 'DSpark · inherited', '本仓库参考实现说明列出 DSpark forward path；config：dspark_block_size=5，dspark_target_layer_ids=[37, 38, 39]。', '加速取决于接受率与验证成本，不能从 config 推断 TPS。', ['dspark']), 'inference', 'config'),
      cite(change('training', 'Post-training update · FP8 + FP4 experts', '官方 News：以 reinforcement learning with self-feedback 提升端到端项目开发；config 量化为 fp8，expert_dtype=fp4。', '保持架构差异与能力差异两个观察维度。'), 'release-date', 'config')],
    evidence: [evidence('deepswe', 'DeepSWE v1.1', 77, '%', 'DeepSeek-V4.1-Flash', '官方同表；Mini-SWE-V2 harness；本卡未列 effort 与 context。', 'model', 74.2), evidence('tb4', 'Terminal-Bench 4.0', 42.3, '%', 'DeepSeek-V4.1-Flash', '官方同表；Claude Code harness；本卡未列 effort 与 context。', 'model', 31.2)],
    sources: [source(hf('deepseek-ai/DeepSeek-V4.1-Flash-1017'), 'Official model card', 'Introduction L45: “a minor update to DeepSeek-V4.1-Flash” / benchmark table / License'), source(hf('deepseek-ai/DeepSeek-V4.1-Flash-1017/blob/main/config.json'), 'Official configuration', 'text_config / vision_config；sha256 8be45ce04760…，与 DeepSeek-V4.1-Flash@dba1be0a 逐字节相同', 'config'),
      source(hf('deepseek-ai/DeepSeek-V4.1-Flash-1017/blob/main/inference/README.md'), 'Reference implementation notes', 'L3–7: “sliding-window plus compressed sparse attention with its two-level indexer, engram n-gram lookups, MoE, Hyper-Connections, and the DSpark forward path”', 'inference'),
      source(hf('deepseek-ai/DeepSeek-V4.1-Flash'), 'Predecessor model card · DeepSeek-V4.1-Flash', 'Introduction L47–53: “adopts a Causal Encoder-Decoder (CED) architecture” / “SWA Bounded Replay” / “DeepSeek-V4.1-Flash uses CSA2” / “Single-Pass mHC” / “DeepSeek-ViT”', 'predecessor'),
      source(hf('deepseek-ai/DeepSeek-V4.1-Flash/blob/main/config.json'), 'Predecessor configuration', 'sha256 8be45ce04760…：与本模型 config.json 逐字节相同', 'predecessor-config'),
      source('https://api-docs.deepseek.com/news/news261017/', 'Release / version date', 'News list: DeepSeek-V4.1-Flash-1017 Release 2026/10/17', 'release-date')],
    topology: topology([['Text / Image', 'Embedding + Vision Encoder'], ['Same 40-layer stack', 'config 与 V4.1-Flash 相同', 'ced'], ['Sliding window + compressed sparse attention', 'Inherited · window 128 · classified as CSA2', 'csa2'], ['MoE', '6 / 384 routed + 1 shared', 'moe'], ['DSpark + LM Head', 'Draft → Verify → Autoregressive output', 'dspark']]),
  }),
  fresh({ id: 'deepseek-v4-flash-vision-exp', family: 'DeepSeek', name: 'DeepSeek-V4-Flash-Vision-Exp', released: '2026-08-31', releaseNote: 'API 首次公布 2026-08-21（官方 News，未提及权重）；开放权重按仓库首次权重提交 2026-08-31（UTC）记录。', weightsUrl: hf('deepseek-ai/DeepSeek-V4-Flash-Vision-Exp'), license: 'MIT', predecessorId: 'deepseek-v4-pro',
    parameters: { backboneB: null, activeB: null, note: '模型卡未列参数量。它在 V4-Flash 架构上新增视觉模块，因此不沿用 V4-Flash 的 284B / 13B。' }, context: '1M · config max_position_embeddings', mechanisms: ['csa', 'hca', 'swa'],
    summary: 'First multimodal V4：在 V4-Flash 架构上加入 Vision Encoder 并继续训练；同一 checkpoint 内含 DSpark 草稿路径。',
    changes: [cite(decoder('模型卡：builds on the DeepSeek-V4-Flash architecture；config：43 layers。'), 'card', 'config'),
      cite(change('input', 'Token Embedding + Vision Encoder', 'DeepSeek-V4 家族首个多模态实验模型；config：vision_n_layers=32，vision_dim=1024，patch 14，downsample 3，vision_max_n_token=384。', '每张图片占用的 token 数有上限；视觉编码器参数与逐请求 KV 分开。'), 'card', 'config'),
      cite(change('position', 'RoPE · YaRN', 'config：qk_rope_head_dim=64，rope_scaling type=yarn（factor 16）；Vision Encoder 使用独立的 vision_rope_theta。', '语言层与视觉编码器的位置信息路径分开读取。', ['rope']), 'config'),
      classify(cite(change('attention', 'DFlash attention · sliding window + KV compression', '模型卡称之为 “DFlash attention”，未给出定义；本仓库参考实现把它描述为 “Multi-head Latent Attention (MLA) with sliding window + optional KV compression”，config：sliding_window=128。CSA + HCA 是本目录的分类，不是本模型卡或 config 的用语：依据是 43 层的 compress_ratios（4 / 128 交替）、index_topk=512、index_n_heads=64 等 Attention 字段与 DeepSeek-V4-Flash@60d8d707 逐项相同，而前代模型卡把这套混合注意力命名为 CSA + HCA；参考实现中 ratio 4 的层带 top-k Indexer，ratio 128 的层没有。', '压缩摘要仍随长度增长；与 V4-Flash 相同的缓存口径。', ['csa', 'hca', 'swa']), 'card', 'inference', 'config', 'predecessor', 'predecessor-config'), 'csa', 'hca'),
      cite(change('residual', 'Hyper-Connections (mHC)', '模型卡：参考推理包含 Hyper-Connections；config：hc_mult=4，hc_sinkhorn_iters=20，与 V4-Flash 相同。前代模型卡称之为 Manifold-Constrained Hyper-Connections (mHC)。', '改善深层信号传播；不等同于 token KV 压缩。', ['mhc']), 'card', 'config', 'predecessor'), cite(moe('config：256 routed experts，top-6 + 1 shared；expert_dtype=fp4。'), 'config'),
      cite(change('decoding', 'DSpark · Draft / Verify', '模型卡：target 与 draft 权重来自同一 checkpoint；官方 vLLM 示例 num_speculative_tokens=3；config：dspark_block_size=5。', '是否启用草稿路径取决于 Runtime；加速依赖接受率。', ['dspark']), 'card', 'config'),
      cite(change('training', 'Continued training · FP8 + FP4 experts', '模型卡：加入视觉模块后 continued training 以获得视觉理解；config 量化为 fp8，expert_dtype=fp4。', '文本任务与 V4-Flash-0731 相当，提升集中在多模态 Agent 任务。'), 'card', 'config')],
    evidence: [evidence('apex', 'ApexBench · Pass@1', 36.5, '%', 'DeepSeek-V4-Flash-0731', '官方同表；V4-Flash-0731 会忽略输入中的多模态元素，属于整模型对比。', 'model', 26.2), evidence('deepswe', 'DeepSWE', 59.3, '%', 'DeepSeek-V4-Flash-0731', '官方同表；DeepSeek Harness minimal mode，max effort，temperature=1，top_p=.95。', 'model', 54.4)],
    sources: [source(hf('deepseek-ai/DeepSeek-V4-Flash-Vision-Exp'), 'Official model card', 'Introduction L41: “builds on the DeepSeek-V4-Flash architecture” / benchmark table / Repository layout L74–76: “DFlash attention”'), source(hf('deepseek-ai/DeepSeek-V4-Flash-Vision-Exp/blob/main/config.json'), 'Official configuration', 'compress_ratios / sliding_window / index_* / vision_* / dspark_* / hc_mult', 'config'),
      source(hf('deepseek-ai/DeepSeek-V4-Flash-Vision-Exp/blob/main/inference/model.py'), 'Reference implementation', 'class Attention L476–478: “Multi-head Latent Attention (MLA) with sliding window + optional KV compression”; Compressor L319–321; Indexer L420–422; indexer only when compress_ratio == 4, L507–512', 'inference'),
      source(hf('deepseek-ai/DeepSeek-V4-Flash'), 'Predecessor model card · DeepSeek-V4-Flash', 'Introduction L47–48: “a hybrid attention mechanism combining Compressed Sparse Attention (CSA) and Heavily Compressed Attention (HCA)” / “Manifold-Constrained Hyper-Connections (mHC)”', 'predecessor'),
      source(hf('deepseek-ai/DeepSeek-V4-Flash/blob/main/config.json'), 'Predecessor configuration', '逐项相同的 Attention 字段：compress_ratios[0:43]、sliding_window、index_topk、index_n_heads、index_head_dim、num_key_value_heads、head_dim、qk_rope_head_dim、compress_rope_theta', 'predecessor-config'),
      source('https://api-docs.deepseek.com/news/news260821/', 'Release / version date', 'API release 2026/08/21; first weights commit in the repository 2026-08-31', 'release-date')],
    topology: topology([['Text / Image', 'Embedding + Vision Encoder · ≤384 tokens per image'], ['DFlash attention', '43 layers · window 128 · classified as CSA / HCA', 'csa'], ['Hyper-Connections', 'Residual stream mixing', 'mhc'], ['MoE', '6 / 256 routed + 1 shared', 'moe'], ['DSpark + LM Head', 'Draft and target in one checkpoint', 'dspark']]),
  }),
  fresh({ id: 'qwen4-35b-a3b', family: 'Qwen', name: 'Qwen4-35B-A3B', released: '2026-12', releaseNote: '模型卡引用月份为 December 2026；仓库首次权重提交为 2026-12-03（UTC），模型卡与 LICENSE 于 12-04 定稿。未找到带日期的官方公告，按月记录。', weightsUrl: hf('Qwen/Qwen4-35B-A3B'), license: 'Apache 2.0', predecessorId: 'qwen38-flash-next',
    parameters: { backboneB: 35, activeB: 3, lookupB: 20, predictionHeadB: 2, note: '模型卡 Language Model 口径：35B with 3B activated, plus 20B n-gram embedding and 2B MTP。四项分别列示，不相加成“总量”，也不从第三方总量反推。' }, context: '1,048,576 native', mechanisms: ['gdn', 'qsa'],
    summary: 'Qwen4 architecture at 35B：GDN + QSA / GR / N-gram Embedding 下放到小型开放模型，原生 1M context。',
    changes: [cite(change('topology', '10 × (3 GDN + 1 QSA)', '40 layers：30 GDN + 10 QSA，每层后接 MoE。', '多数层维护固定状态，少数层读取稀疏历史。', ['gdn', 'qsa']), 'card', 'config'),
      change('input', 'N-gram Embedding · 20B', 'Layer 2 加入 bigram / trigram 查表嵌入，10,000,000 表项；另有 Vision Encoder。', '增加 lookup memory，而不是逐请求 KV；模型卡称其不增加计算与加速器内存开销。', ['ngram']),
      change('position', 'Partial RoPE · QSA', 'QSA head dimension=256，其中 rotary dimension=64。', 'RoPE 维度属于 QSA 分支，不直接套用到 GDN state。', ['rope']),
      attention(['gdn', 'qsa'], '模型卡 Hidden Layout：3 × (Gated DeltaNet → MoE) → 1 × (Qwen Sparse Attention → MoE)。GDN：32 V / 16 QK heads；QSA：16 Q / 2 KV heads；Indexer 为 MQA（4 Query heads + 1 shared Key head），budget 512 blocks，即 2048 tokens。'),
      change('residual', 'GR · 4 Residual Streams', 'Gated Residual：4 branches，bottleneck rank 256。', 'GR 沿深度传递，GDN / QSA 沿 token 时间轴混合。', ['gr']), moe('256 experts，8 routed + 1 shared；expert intermediate dimension 512。'),
      mtp('额外 2B MTP；1 layer，采用 multi-step 训练。2026-12-07 仓库更新了 MTP 权重，主模型权重未变。')],
    evidence: [],
    sources: [source(hf('Qwen/Qwen4-35B-A3B'), 'Official model card', 'Model Overview / Qwen4 Highlights / Citation'), source(hf('Qwen/Qwen4-35B-A3B/blob/main/config.json'), 'Official configuration', 'text_config.layer_types / indexer_* / ngram_* / hc_*', 'config')],
    topology: topology([['Embedding + Vision', 'Text / Image → hidden state'], ['N-gram Lookup', 'Layer 2 · 20B table', 'ngram'], ['GR Read → GDN / QSA', '4 streams · 30 GDN + 10 QSA', 'gr'], ['MoE → GR Write', '8 routed + 1 shared of 256', 'moe'], ['LM Head + MTP', '35B / 3B active + 2B MTP', 'mtp']]),
  }),
  fresh({ id: 'qwen38-27b', family: 'Qwen', name: 'Qwen3.8-27B', released: '2026-08', weightsUrl: hf('Qwen/Qwen3.8-27B'), license: 'Apache 2.0', predecessorId: 'qwen35-397b', parameters: { backboneB: 27, activeB: 27 }, context: '262,144 native → 1M extended', mechanisms: ['gdn', 'gqa'],
    summary: 'Dense GDN hybrid：沿用 Qwen3.5 的 GDN + Gated Attention 骨架，以 27B Dense 形态面向本地部署。',
    changes: [cite(change('topology', '16 × (3 GDN + 1 Gated Attention)', '64 layers：48 GDN + 16 Gated Attention，每层后接 FFN；模型卡：built on the architectural foundation of Qwen3.5。', '多数层维护固定状态，Gated Attention 层的 KV 仍随长度增长。', ['gdn']), 'card', 'config'), input(true),
      change('position', 'Partial RoPE · Gated Attention', 'Gated Attention head dimension=256，其中 rotary dimension=64；超过 262,144 tokens 时官方建议用 YaRN 缩放。', 'RoPE 维度属于 Gated Attention 分支；1M 是扩展用法，不是原生范围。', ['rope']),
      classify(change('attention', 'Gated DeltaNet + Gated Attention', '模型卡 Hidden Layout：3 × (Gated DeltaNet → FFN) → 1 × (Gated Attention → FFN)。GDN：48 V / 16 QK heads，head dimension 128；Gated Attention：24 Q / 4 KV heads，head dimension 256。GQA 是本目录的分类：模型卡只称 “Gated Attention”，这里按 24 个 Q heads 共享 4 个 KV heads 的头分组归类。', '区分存储量、主 Attention 读取量和额外状态。', ['gdn', 'gqa']), 'gqa'),
      change('ffn', 'Dense FFN', 'Dense 模型：FFN intermediate dimension 17,408，无专家路由。', '权重存储与激活计算规模接近。'), cite(mtp('MTP：trained with multiple steps；config：mtp_num_hidden_layers=1。'), 'card', 'config')],
    evidence: [evidence('deepswe', 'DeepSWE 1.1', 42.2, '%', 'Qwen3.6-27B', '官方同表；Claude Code harness，temperature=1，top_p=.95，256K context。', 'model', 13.3), evidence('swepro', 'SWE-bench Pro', 61.7, '%', 'Qwen3.6-27B', '官方同表；Claude Code harness，temperature=1，top_p=.95，256K context；问题任务经官方修正后重测。', 'model', 53.5)],
    sources: [source(hf('Qwen/Qwen3.8-27B'), 'Official model card', 'Model Overview / Benchmark Results / Best Practices'), source(hf('Qwen/Qwen3.8-27B/blob/main/config.json'), 'Official configuration', 'text_config.layer_types / mtp_num_hidden_layers', 'config'), source('https://qwen.ai/blog?id=qwen3.8', 'Release / version date', 'Model-card citation: Qwen3.8, August 2026', 'release-date')],
    topology: topology([['Embedding + Vision', 'Text / Image / Video → hidden state'], ['16 × (3 GDN + 1 Gated Attention)', '48 GDN + 16 Gated Attention · 24 Q / 4 KV heads', 'gdn'], ['Dense FFN', 'Intermediate dimension 17,408'], ['Residual → Repeat', '沿 Layer depth 传递表征'], ['LM Head + MTP', 'Multi-step trained MTP', 'mtp']]),
  }),
  fresh({ id: 'minimax-m31-flash', family: 'MiniMax', name: 'MiniMax M3.1 Flash', released: '2026-10-23', releaseNote: 'API 首发 2026-10-19（官方博客写明权重稍后发布）；开放权重按仓库首次权重提交 2026-10-23（UTC）记录。', weightsUrl: hf('MiniMaxAI/MiniMax-M3.1-Flash'), license: 'MiniMax Community License', predecessorId: 'minimax-m3',
    parameters: { backboneB: 428, activeB: 23, note: '模型卡：approximately 428B total；23B activated per token。与 MiniMax M3 的官方规模相同。' }, context: '1M', mechanisms: ['msa'],
    summary: 'MSA throughout + QAT + DSpark：保留 M3 的 MoE 主干与规模，把最前面三层也换成稀疏注意力，并以 DSpark 取代 EAGLE-like MTP。',
    changes: [cite(decoder('模型卡：retains M3’s core mixture-of-experts architecture；config：60 layers。'), 'card', 'config'), input(true),
      cite(change('position', 'Partial RoPE', 'config：head_dim=128，rotary_dim=64（partial_rotary_factor=0.5），rope_theta=1e7。', '只有一半的 head 维度携带旋转位置信息。', ['rope']), 'config'),
      cite(change('attention', 'MSA · all 60 layers', '模型卡：Attention · MiniMax Sparse Attention (MSA) throughout the model——M3 最前面的三个 full-attention 层改为 sparse attention。config：60 层 sparse_attention_freq 全为 1；block size 128，top-16 blocks，4 index heads；64 Q / 4 KV heads。', '稀疏主读取覆盖全部层；块索引与历史 KV 仍需存储。', ['msa', 'indexer']), 'card', 'config'),
      cite(moe('约 428B total / 23B active；config：128 experts，4 per token + 1 shared。'), 'card', 'config'),
      cite(change('decoding', 'DSpark · Draft Head', '模型卡：DSpark 取代此前 EAGLE-like 的 MTP 方案；draft head 随权重发布，需由兼容的 serving 实现启用。', '加速取决于接受率与验证成本；config 已不含 num_mtp_modules。', ['dspark']), 'card', 'config'),
      cite(change('training', 'QAT · MXFP8 + NVFP4 experts', '模型卡：routed MoE experts 与 attention paths 在训练中量化；config：quant_method=mxfp8，moe_quant_algo=NVFP4。', '量化感知训练是 checkpoint 属性，不等同于任意 Runtime 的缓存布局。'), 'card', 'config')],
    evidence: [evidence('deepswe', 'DeepSWE v1.1', 73.7, '%', 'DeepSeek-V4.1-Flash', '官方同表；mini-SWE-agent 2.4.5，512K context；官方权重，第三方量化可能不同。', 'model', 74.2), evidence('osworld', 'OSWorld 2.0', 61.7, '%', 'Kimi K3', '官方同表；0808 Full release；各模型取发布时最高报告值，评测口径并非同批。', 'model', 58.3)],
    sources: [source(hf('MiniMaxAI/MiniMax-M3.1-Flash'), 'Official model card', 'Model at a Glance / What’s New in M3.1-Flash / Evaluation Notes'), source(hf('MiniMaxAI/MiniMax-M3.1-Flash/blob/main/config.json'), 'Official configuration', 'text_config.sparse_attention_config / quantization_config', 'config'), source('https://www.minimax.io/blog/minimax-m31f', 'Release / version date', 'Blog dated 2026-10-19: “Model weights will be released later.”', 'release-date'), source(hf('MiniMaxAI/MiniMax-M3.1-Flash/blob/main/LICENSE'), 'Official weights license', 'MINIMAX COMMUNITY LICENSE', 'license')],
    topology: topology([['Vision + Embedding', 'Text / Image / Video inputs'], ['MSA × 60 layers', 'Top-16 blocks of 128 tokens + local block', 'msa'], ['MoE', '4 / 128 routed + 1 shared', 'moe'], ['Residual → Repeat', '沿 Layer depth 传递表征'], ['DSpark + LM Head', 'Draft head ships with the weights', 'dspark']]),
  }),
  fresh({ id: 'kimi-k31-pro', family: 'Kimi', name: 'Kimi K3.1 Pro', released: '2026-11', releaseNote: '产品与 API 首发见官方博客；博客写明完整权重 “by Nov 4, 2026”，仓库首个含权重的提交为 2026-11-02（UTC）。具体开放日不确定，按月记录。', weightsUrl: hf('moonshotai/Kimi-K3.1-Pro'), license: 'Kimi K3.1 Pro License', predecessorId: 'kimi-k3',
    parameters: { backboneB: 2800, activeB: 104, note: '模型卡：Total Parameters 2.8T / Activated Parameters 104B；Vision Encoder 401M 另列。规模与 Kimi K3 相同，差异在 Attention 层类型。' }, context: '1,048,576 tokens', mechanisms: ['kda', 'dsa'],
    summary: 'KDA + Gated DSA：由 Kimi K3 post-train 而来，把 24 个 full-attention Gated MLA 层换成稀疏读取的 Gated DSA。',
    changes: [cite(change('topology', 'Hybrid Architecture · 93 layers', '69 KDA + 24 Gated DSA，其中 1 个 Dense layer；模型卡：post-trained from Kimi K3。', '固定状态池与稀疏读取的逐 token KV 池并存。', ['kda', 'dsa']), 'card', 'config'), input(true),
      cite(change('attention', 'KDA + Gated DSA', '模型卡 Attention-Layer Composition：69 KDA + 24 Gated DSA——“we replace the full-attention Gated MLA layers with Gated DeepSeek Sparse Attention (Gated DSA) layers”。DSA Indexer：32 heads × 128 dim，Top-K 2048；config 的 dsa_layers 共 24 层，并保留 kv_lora_rank=512。', '主读取变为稀疏；Indexer 的计算与存储另计，KDA 层仍是固定状态。', ['kda', 'dsa', 'indexer']), 'card', 'config'),
      cite(change('residual', 'AttnRes · inherited', 'config 保留 attn_res_block_size=12；模型卡的 Model Summary 未单列此项。', '沿用 Kimi K3 的纵向聚合路径；不从名称推断更多细节。', ['attnres']), 'config'),
      moe('Latent MoE：896 experts，top-16 + 2 shared；Latent MoE Dimension 3584；104B activated。'),
      change('training', 'Joint RL post-training · MXFP4 / MXFP8 QAT', '模型卡：在 Kimi K3 上做跨数百个下游领域的大规模 joint reinforcement learning；量化为 MXFP4 weights / MXFP8 activations（QAT）。', '能力提升同时来自 post-training 与 Attention 层替换，不能单项归因。')],
    evidence: [evidence('tb4', 'Terminal-Bench 4.0', 65.7, '%', 'DeepSeek-V4.1-Flash-1017', '官方同表；K3.1 Pro 用 Claude Code harness，max effort，temperature=1，top_p=.95；对比值取自对方发布页。', 'model', 42.3), evidence('deepswe', 'DeepSWE v1.1', 75.5, '%', 'DeepSeek-V4.1-Flash-1017', '官方同表；K3.1 Pro 用 Claude Code harness，max effort；对比值取自对方技术资料，harness 不同。', 'model', 77)],
    sources: [source(hf('moonshotai/Kimi-K3.1-Pro'), 'Official model card', 'Model Summary / Evaluation Results / Evaluation Footnotes'), source(hf('moonshotai/Kimi-K3.1-Pro/blob/main/config.json'), 'Official configuration', 'text_config.dsa_config / linear_attn_config / attn_res_block_size', 'config'), source('https://www.kimi.ai/blog/kimi-k3-1-pro', 'Release / version date', 'Availability: “Full model weights will be released by Nov 4, 2026.”', 'release-date'), source(hf('moonshotai/Kimi-K3.1-Pro/blob/main/LICENSE'), 'Official weights license', 'Kimi K3.1-Pro License', 'license')],
    topology: topology([['MoonViT-V2 + Embedding', 'Text / Image'], ['69 KDA + 24 Gated DSA', '固定状态 + 稀疏读取的 KV', 'kda'], ['DSA Indexer', '32 heads · Top-K 2048', 'indexer'], ['Latent MoE', '16 / 896 routed + 2 shared', 'moe'], ['LM Head', 'Autoregressive output']]),
  }),
  fresh({ id: 'mistral-large-4', family: 'Mistral', name: 'Mistral Large 4 · 1T-A52B', released: '2026-10-29', releaseNote: '开放权重公告（官方博客 datePublished）与仓库 Initial release 提交均为 2026-10-29。', weightsUrl: hf('mistralai/Mistral-Large-4-1T-A52B'), license: 'Mistral Ecosystem Open-Weight License',
    parameters: { backboneB: 1000, activeB: 49, note: '模型卡：约 1T total；49B active per token，计入 embeddings 与 output layers 为 52B（仓库名中的 A52B）。官方文档模型页另列 1050B / 52B。' }, context: '1M', mechanisms: ['dsa', 'mla'],
    summary: 'DSA + YOCO KV sharing：从激进的 KV 压缩设计 “手术” 回 full attention，再适配 DeepSeek Sparse Attention 的 1T 新基座。',
    changes: [cite(decoder('模型卡：trained from scratch 的原生多模态 MoE；config：72 layers，首层 Dense、其余 71 层 MoE。'), 'card', 'config'),
      cite(change('input', 'Token Embedding + Vision Encoder', 'Pixtral-style Vision Encoder，1.6B 参数、从零训练；按原始宽高比处理，最大 1540×1540，2×2 patch merger。', '视觉编码器参数与语言主干、逐请求 KV 分开。'), 'card', 'paper'),
      cite(change('position', 'RoPE + NoPE layers · LeRoPE', '技术报告：原 global 层保持 NoPE（config：no_rope_layer_interval=4），其余层用 RoPE，并以 LeRoPE + SSMax 让改造后的层读取更长上下文。', '不同层的位置编码配置不同，不能按单一 RoPE 理解。', ['rope']), 'paper', 'config'),
      classify(cite(change('attention', 'DSA · YOCO KV sharing (indexed_attention)', '技术报告 §1：“converting our model to full attention, then DeepSeek Sparse Attention (DSA)”；§3.2.3：“we adapted ML4 to DSA, using lightweight indexers to select the top-2,048 key tokens for each query”，原 SWA 层按组共享一个 Indexer；§3.2.2：“preserving YOCO sharing among the original global-attention layers in the second half of the network”。config：72 层均为 indexed_attention，index_topk=2048，9 层复用 layer 35 的 KV。MLA 是本目录的分类：技术报告只在初始设计中写 “Ragged multi-head latent attention (MLA)”，没有明说发布的模型仍是 MLA；依据是发布的 config 保留 kv_lora_rank=512 与 kv_a_proj_with_mqa / kv_b_proj 模块名。', '主读取稀疏；Indexer 与被复用的 KV 分别记账。', ['dsa', 'mla', 'indexer', 'kv-sharing']), 'paper', 'config'), 'mla'),
      cite(moe('128 routed experts，4 active + 1 shared；约 1T total / 49B active per token。'), 'card', 'config'),
      change('decoding', 'DSpark · Embedded Draft Head', 'Checkpoint 内含 DSpark draft head：3 个 dense MLA draft layers（BF16），用 recurrent Markov head 一次提出 3 个 token。', 'Draft head 改变速度而不改变 target 输出；是否启用取决于 Runtime。', ['dspark']),
      cite(change('training', 'AdamW pre-training · FP8', '技术报告：3,840 张 GB200 上预训练 45 天，AdamW β=(0.975, 0.975)，使用 FP8 低精度训练；RL 阶段改用 Muon。', '架构、数据与训练配方同时变化；评测不能单独归因于 DSA。'), 'paper')],
    evidence: [evidence('dspark', 'DSpark throughput', 1.9, '×', 'Target model alone', '官方 “up to” 上限值；模型卡未列硬件与并发，num_speculative_tokens=3。不能与其他模型的加速比横比。', 'runtime'), evidence('deepswe', 'DeepSWE 1.1', 65.2, '%', 'GLM-5.3', '技术报告 Table 3 的整模型结果；表内未列 harness / effort / context，不与其他模型卡的数值合并排名。', 'model', 66.9, 'paper')],
    sources: [source(hf('mistralai/Mistral-Large-4-1T-A52B'), 'Official model card', 'Key Features / Speculative decoding (DSpark) / License'), source(hf('mistralai/Mistral-Large-4-1T-A52B/blob/main/config.json'), 'Official configuration', 'text_config.layer_types = indexed_attention ×72 / index_topk / indexer_types / kv_source_layers / no_rope_layers / kv_lora_rank；quantization_config.modules_to_not_convert（kv_a_proj_with_mqa、kv_b_proj、indexer.*）', 'config'), source(hf('mistralai/Mistral-Large-4-1T-A52B/blob/main/assets/technical_report.pdf'), 'Technical report', '§1 p.1（full attention → DSA）/ §2.3 pp.2–3 Training / §3.1 p.4（Ragged MLA、CLA、YOCO）/ §3.2.2 p.7（YOCO preserved）/ §3.2.3 pp.8–9（DSA，top-2,048，shared indexer）/ §4 p.14（Muon）/ §5 p.19 Table 3', 'paper'), source('https://mistral.ai/news/mistral-large-4-oss/', 'Release / version date', 'datePublished 2026-10-29', 'release-date'), source('https://docs.mistral.ai/models/mistral-large-4-0', 'Official model page', 'Weights table: parameters 1050B / active 52B', 'docs'), source(hf('mistralai/Mistral-Large-4-1T-A52B/blob/main/LICENSE'), 'Official weights license', 'Mistral Ecosystem Open-Weight License', 'license')],
    topology: topology([['Pixtral-style Vision + Embedding', 'Text / Image inputs'], ['DSA × 72 layers', 'indexed_attention · top-2,048 keys per query', 'dsa'], ['YOCO KV sharing', '后半段 9 层复用 layer 35 的 KV', 'kv-sharing'], ['MoE', '4 / 128 routed + 1 shared', 'moe'], ['DSpark + LM Head', '3-token draft block', 'dspark']]),
  }),
  fresh({ id: 'nemotron-35-super-vl', family: 'Nemotron', name: 'Nemotron 3.5 Super VL · 120B-A12B', released: '2026-10-15', weightsUrl: hf('nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-BF16'), license: 'OpenMDW-1.1', predecessorId: 'nemotron-3-super',
    parameters: { backboneB: 120, activeB: 12, note: '模型卡口径：120B total / 12B active。' }, context: '1M', mechanisms: ['gqa'],
    summary: 'Nemotron 3 Super + vision：语言主干由 Nemotron 3 Super Base 初始化，接入 C-RADIO Vision Encoder，并把上下文扩展到 1M。',
    changes: [cite(change('topology', 'Mamba-2 / Attention Hybrid', '模型卡：interleaved Mamba-2、MoE 与 attention layers；config：88 blocks = 40 Mamba-2 + 40 MoE + 8 Attention。', 'SSM state 与 Attention KV 需要分别管理。', ['ssm']), 'card', 'config'),
      change('input', 'Token Embedding + C-RADIO Vision Encoder', 'C-RADIO Vision Encoder 与 vision-language connector 把图像、文档页和视频帧转换为语言主干可处理的表征。', '视觉输入与文本共享同一 context window。'),
      classify(cite(change('attention', 'Mamba-2 + Attention · 32 Q / 2 KV heads', '模型卡：interleaved Mamba-2、MoE 与 attention layers；config：8 个 Attention block，num_attention_heads=32 / num_key_value_heads=2，其余序列混合由 Mamba-2 完成（ssm_state_size=128）。GQA 是本目录的分类：模型卡与 config 都没有使用这个名称，这里按 32 个 Q heads 共享 2 个 KV heads 的标准头分组归类。', '本实验室只对 GQA 分支提供数值演示；不将 Mamba 替换成 KDA。', ['ssm', 'gqa']), 'card', 'config'), 'gqa'),
      cite(moe('模型卡：每个 MoE layer 512 routed experts；config：top-22 + 1 shared，moe_latent_size=1024。'), 'card', 'config'),
      mtp('Shared MTP head 递归预测后续 token，用于原生 speculative decoding；官方部署示例使用 5 个 draft tokens。'),
      change('training', 'Init from Nemotron 3 Super Base · staged recipe', '语言主干由 Nemotron 3 Super Base 初始化；先训练 MTP head，再自 Nemotron 3 Ultra Base 蒸馏 1T tokens，随后 1M-context 扩展、Vision-Language 训练、SFT 与 RL / 多教师蒸馏。', '能力变化主要来自训练与视觉扩展，不是新的序列混合机制。')],
    evidence: [evidence('gpqa', 'GPQA-Diamond', 89.52, '%', 'Nemotron 3 Ultra', '官方同表；全部结果经 NeMo Gym 采集，逐项采样参数见其公开 recipes。', 'model', 87), evidence('swe', 'SWE-bench Verified', 71.1, '%', 'Nemotron 3 Ultra', '官方同表；全部结果经 NeMo Gym 采集；不是与本目录其他模型卡的同批测试。', 'model', 73.9)],
    sources: [source(hf('nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-BF16'), 'Official model card', 'Model Summary / Release Date / Model Architecture / Training Methodology'), source(hf('nvidia/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-BF16/blob/main/config.json'), 'Official configuration', 'llm_config.layers_block_type / num_key_value_heads / n_routed_experts', 'config'), source('https://openmdw.ai/license/1-1/', 'Official weights license', 'Card metadata license_name: openmdw-1.1；仓库内没有 LICENSE 文件', 'license')],
    topology: topology([['C-RADIO Vision + Embedding', 'Text / Image / Video inputs'], ['Mamba-2', 'SSM recurrence ≠ delta rule', 'ssm'], ['Attention blocks × 8', '32 Q / 2 KV heads · classified as GQA', 'gqa'], ['MoE', '22 / 512 routed + 1 shared · moe_latent_size 1024', 'moe'], ['LM Head + MTP', 'Shared head · recursive drafts', 'mtp']]),
  }),
])(makeAuthoring('2026-12-07'))
const datedSources: Record<string, [string, string]> = {
  'qwen38-flash-next': ['https://qwen.ai/blog?id=qwen3.8-flash-next', 'August 2026 release; bibliography month in official model card'],
  'glm-53': ['https://zcode.z.ai/en/changelog', 'GLM-5.3 announced in August; weights repository verified separately'],
  'glm-53-flash': ['https://zcode.z.ai/en/changelog', 'August availability; September 12 AutoClaw article is a later publication, not the first release'],
  'gemma4-31b': ['https://blog.google/innovation-and-ai/technology/ai/google-ai-updates-april-2026/', 'April 2026 model release recap'],
  'gemma4-26b': ['https://blog.google/innovation-and-ai/technology/ai/google-ai-updates-april-2026/', 'April 2026 model release recap'],
  'gemma4-12b': ['https://blog.google/innovation-and-ai/technology/developers-tools/introducing-gemma-4-12b/', 'June 3, 2026 announcement'],
  'minimax-m3': ['https://www.minimax.io/blog/minimax-m3', 'June 1, 2026 announcement; official site dates may differ by timezone'],
  'kimi-k3': ['https://www.kimi.com/en/help/agent/agent-overview', 'July 16 model announcement; full weights July 27, 2026'],
  'mistral-medium-35': ['https://docs.mistral.ai/models/mistral-medium-3-5-26-04', 'April 28 model-version date; Vibe remote-agent launch article is May 22'],
  'deepseek-v41-flash': ['https://www.deepseek.com/en/news/deepseek-v4-1-flash/', 'September 10, 2026 announcement'],
}
function freezeProfile(m: ArchitectureModel): ArchitectureModel {
  const verified = WEIGHT_REVISIONS[m.weightsUrl.replace('https://huggingface.co/', '')]
  const date = datedSources[m.id]
  const sources = date ? [...m.sources, source(date[0], 'Release / version date', date[1], 'release-date')] : m.sources
  if (m.id === 'glm-53') sources.push(source(hf('zai-org/GLM-5.3/blob/main/LICENSE'), 'Official weights license', 'GLM-5.3 License', 'license'))
  const meta = MODEL_MAP_META[m.id]
  const deltas = AXIS_DELTAS[m.id]
  return { ...m, weightsRevision: verified?.revision,
    // Presentation-only joins (story, short map label, edge kind, reviewed axis deltas); the entry's facts are untouched.
    story: MODEL_STORIES[m.id], mapLabel: meta?.mapLabel, predecessorKind: m.predecessorId ? meta?.predecessorKind ?? 'successor' : undefined,
    changes: deltas ? m.changes.map(c => (deltas[c.axis] ? { ...c, delta: deltas[c.axis] } : c)) : m.changes,
    // An authored note wins; the generic notes below only fill the gap.
    releaseNote: m.releaseNote ?? (m.id === 'kimi-k3' ? '首次公布 2026-07-16；完整权重 2026-07-27。' : m.id === 'mistral-medium-35' ? '使用官方 model-version date 2026-04-28；Vibe 发布文章日期为 2026-05-22。' : m.released.length === 7 ? '按官方发布月份记录；不将仓库创建或最后更新日期当作发布日。' : undefined),
    sources: sources.map(s => {
      const match = s.url.match(/^https:\/\/huggingface.co\/([^/]+\/[^/]+)(.*)$/)
      if (!match) return s
      const rev = WEIGHT_REVISIONS[match[1]]?.revision
      return rev ? { ...s, url: match[2] === '' ? `${s.url}/blob/${rev}/README.md` : s.url.replace('/blob/main/', `/blob/${rev}/`) } : s
    }),
  }
}
// Official open-weight releases that exist but fail the profile gate (fewer than three source-backed axes).
// Shown as one footnote line under the list; a release that could not be verified at all is left out entirely.
export const UNPROFILED_RELEASES: UnprofiledRelease[] = []
export const ARCHITECTURE_MODELS: ArchitectureModel[] = [...legacy, ...modern, ...additions].map(freezeProfile).sort((a, b) => b.released.localeCompare(a.released) || a.name.localeCompare(b.name))
export const CLASSIC_BASELINE: ArchitectureChange[] = axes([
  decoder('教学对比基线：经典 Transformer 的 causal decoder block；不指代某个已发布模型。'), input(),
  change('position', 'Sinusoidal Position Encoding', '原始 Transformer 使用 sinusoidal positions。', '位置编码与网络主干结构分开比较。'),
  attention(['mha']), change('residual', 'Post-Norm · LayerNorm', 'Residual addition 后进行 LayerNorm。', '作为历史组件基线。'), dense('ReLU · Dense FFN'),
  change('decoding', 'Next-token Prediction', '因果位置预测下一 token。', '不使用附加 draft head。'), change('training', 'Adam', '历史教学基线；不作为现代模型的性能对照。', '本基线没有 Benchmark 数字。'),
])
export function getArchitectureModel(id: string | null): ArchitectureModel | undefined { return ARCHITECTURE_MODELS.find(m => m.id === id) }
export function modelSearchText(m: ArchitectureModel): string { return [m.name, m.vendor, vendorOfFamily(m.family).chinese, m.family, m.summary, ...m.changes.flatMap(c => [c.label, c.explanation, ...c.terms.map(t => `${TERMS[t].short} ${TERMS[t].english} ${TERMS[t].chinese}`)])].join(' ').toLowerCase() }
export function parameterLabel(m: ArchitectureModel): string {
  const p = m.parameters
  const size = p.backboneB === null ? 'Not disclosed' : p.backboneB >= 1000 ? `${Number((p.backboneB / 1000).toFixed(3))}T` : `${p.backboneB}B`
  if (p.prefillActiveB !== undefined) return `${size} · Prefill ${p.prefillActiveB}B / Decode ${p.decodeActiveB}B active`
  if (p.backboneB === null) return 'Parameters · 未单独披露'
  return p.activeB === p.backboneB ? `${size} Dense` : `${size} / ${p.activeB ?? '—'}B active`
}
