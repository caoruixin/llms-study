// Learner-facing narrative and presentation metadata for the Architecture Atlas, joined onto each catalog entry by
// `architectureModels.ts` (`story`, `mapLabel`, `predecessorKind`, per-axis `delta`).
//
// Authoring rules (enforced by `architectureStories.test.ts` and `src/lib/evolution/axisDiff.test.ts`):
//   · Every model has a story. `what` = what changed, `why` = why it matters, 1–2 plain Chinese sentences each,
//     positive voice; a caveat is ONE short line.
//   · A story states what its OWN entry states, and may only use numbers that appear in that entry. No pricing, no
//     industry-history generalisation ("成为常规做法"), no ranking or priority claim ("首创 / first / 最早").
//   · Another model may be mentioned only as an explicit catalog relation (「目录里 X 以它为对照基线」,
//     「目录里的 X 条目记录的是…」), by its catalog name or map label, and only if it is the model's predecessor, a
//     direct successor, or an entry of the same vendor — so the cross-reference can be checked against that entry.
//   · `predecessorKind` says what the entry's own text says about the relation to `predecessorId`.
//   · `AXIS_DELTAS` overrides the term-set diff against the model's DEFAULT baseline only where the term sets would
//     mislead (a change with no TermId, a tag one entry carries and the other does not, free-text training axes).
import type { AxisDelta, AxisId, ModelStory, PredecessorKind, TermId } from './architectureTypes'

export const MODEL_STORIES: Record<string, ModelStory> = {
  'llama3-70b': {
    what: '把现代 Dense Decoder 的几件默认件凑齐了：GQA（64 个 Query 头共享 8 个 KV 头）、RoPE、Pre-Norm RMSNorm 和 SwiGLU。',
    why: '它是一个干净的参照：缓存按 KV 头数缩小，其余部分仍是每个 token 走完整的 Dense FFN。',
    caveat: '初始版本的上下文只有 8K。',
  },
  'deepseek-v3': {
    what: '同时做了三件事：用 MLA 把每个 token 的缓存压成 512 维 latent 加 64 维 RoPE key；FFN 换成 MoE，671B 参数里每个 token 只激活 37B；训练时加入 MTP 目标。',
    why: 'MLA 让每个 token 要缓存的东西变少，MoE 让每个 token 要算的参数变少。目录里 DeepSeek-V3.2-Exp 以它为对照基线。',
    caveat: '576 个元素是每 token 每层的缓存维度，不是整套服务的显存。',
  },
  'qwen3-235b': {
    what: '标准的现代配置加上 MoE：94 层，64 个 Query 头共享 4 个 KV 头，128 个专家里每个 token 选 8 个。',
    why: '235B 参数里每个 token 只用到 22B，是读懂“总参数 / 激活参数”这一对数字的好例子；同一个模型还支持 thinking 与 non-thinking 两种模式。',
  },
  'kimi-k2': {
    what: 'MLA 加大规模 MoE：384 个路由专家里每个 token 选 8 个，另有 1 个共享专家，1.04T 参数只激活 32B。',
    why: 'MLA 管缓存，MoE 管每个 token 的计算量，所以万亿量级的总参数只需要激活其中一小部分；训练上用 MuonClip（Muon 加 QK clipping）保持稳定。',
  },
  'glm-45': {
    what: '现代基线加 MoE：GQA、RoPE、Pre-Norm RMSNorm，355B 参数里每个 token 激活 32B。',
    why: '目录里 GLM-5 以它为对照基线：GLM-5 的条目在注意力一项记录的是 DSA，这里记录的是 GQA。',
  },
  'deepseek-v32': {
    what: '在 MLA 上加了一个 Lightning Indexer：先给历史打分，主 Attention 只读分数最高的 2048 个 token。',
    why: '主 Attention 每步读多少不再跟着上下文变长；主缓存没有变小，还多了一份索引要算、要存。',
    caveat: '这是 Exp 实验版，目录不把它和后来正式版的评测混在一起。',
  },
  'qwen35-397b': {
    what: '把大部分注意力层换成 Gated DeltaNet：60 层里每 3 层 GDN 配 1 层 Gated Attention；同时接入视觉编码器，路由专家增加到 512 个。',
    why: 'GDN 层只维护固定大小的状态，不随上下文增长；留下的注意力层仍然有 KV，负责精确回看。',
  },
  'glm-5': {
    what: '注意力从 GQA 换成 DeepSeek Sparse Attention（DSA）路线，并加入 MTP 训练目标；规模是 744B 参数、每个 token 激活 40B。',
    why: '条目写的是“采用 DeepSeek Sparse Attention 路线”：先选再读，主 Attention 只读被选中的那部分历史。',
  },
  'nemotron-3-super': {
    what: '走的是另一条路：Mamba-2 状态空间层、MoE 和选定的 GQA 注意力层交错排列，专家计算放在更低维的 latent 空间里（LatentMoE）。',
    why: '多数序列混合由递归状态完成，只有选定的注意力层去读全局历史；上下文为 1M。',
    caveat: 'Mamba-2 的状态更新和 GDN / KDA 的 delta rule 不是一回事。',
  },
  'mistral-small-4': {
    what: '36 层 Decoder，用 MLA 的低秩 KV 路径（kv_lora_rank=256）配稀疏 MoE：128 个专家里每个 token 用 4 个。',
    why: '119B 参数只激活 6.5B；另外单独发布了一个 EAGLE 草稿头，在支持的 Runtime 里可以用来做投机解码。',
  },
  'gemma4-31b': {
    what: '60 层 Dense Decoder，局部滑动窗口层（窗口 1024）和全局注意力层交替，最后一层是全局层。',
    why: '滑动窗口层只看最近 1024 个 token，缓存有上限；全局层负责长距离信息，并使用统一的 Key / Value 与 p-RoPE。',
  },
  'gemma4-26b': {
    what: '注意力一项和目录里的 Gemma 4 31B 条目相同（局部窗口加全局层），FFN 是 MoE：30 层，128 个专家里每个 token 用 8 个，再加 1 个共享专家。',
    why: '25.2B 参数只激活 3.8B；和目录里的 Gemma 4 31B 条目放在一起，可以对照同一套注意力下 Dense 与 MoE 的区别。',
  },
  'deepseek-v4-pro': {
    what: '注意力换成 CSA / HCA：把一段 token 压成一条摘要再存，只在最近的滑动窗口里保留原始 KV；纵向用 mHC 改造 residual。',
    why: '官方的架构对比里，1M 上下文下 V4-Pro 的 KV Cache 约为 V3.2 的 10%，单 token 推理 FLOPs 约为 27%。',
    caveat: '这两个比例是官方的架构测量，不等于端到端吞吐。',
  },
  'mistral-medium-35': {
    what: '88 层的 Dense 模型，128B 参数全部参与每个 token 的计算；注意力是 GQA，96 个 Query 头共享 8 个 KV 头。',
    why: '这里走的是头共享（GQA）路线；目录里同厂的 Small 4 条目在注意力一项记录的是 MLA（低秩 KV 路径）。可选的 EAGLE 草稿头单独发布。',
  },
  'minimax-m3': {
    what: '用 MSA 做块级的稀疏读取：先按块给历史打分，只读选中的块，同时始终保留当前的局部块。',
    why: '它面向 1M 上下文；官方给出的整体对比是 Prefill 快 9 倍、Decode 快 15 倍（相对 MiniMax M2）。',
    caveat: '这两个倍数是整模型对比，不能只归因于 MSA。',
  },
  'gemma4-12b': {
    what: '去掉了独立的视觉和音频编码器：图像 patch 和音频波形经过一层轻量线性投影，直接进入同一个 48 层 Decoder。',
    why: '多模态不再需要额外的编码器模块；注意力仍是 Gemma 4 的局部窗口加全局层组合。',
  },
  'glm-52': {
    what: '注意力仍是 DSA，新增 IndexShare：多层之间复用索引器的相关计算。',
    why: '稀疏读取里索引器本身也有成本，跨层复用后不必每层重算一遍；主 KV 仍然需要保存。',
    caveat: '官方只给出 checkpoint 标注的 753B 参数，没有拆分 backbone 和激活参数。',
  },
  'kimi-k3': {
    what: '93 层里 69 层换成 KDA（每层只维护固定大小的状态），留 24 层 Gated MLA；纵向新增 AttnRes，可以选择性地聚合更早层的表征；同时接入视觉输入。',
    why: '固定状态的层不随上下文增长，剩下的 MLA 层仍有逐 token 的 KV。官方给出的综合缩放效率是 Kimi K2 的 2.5 倍。',
    caveat: '2.5 倍是 KDA、AttnRes 和 Stable LatentMoE 合在一起的结果，不能归到单项。',
  },
  'glm-53': {
    what: '架构没有变：沿用 GLM-5.2 的基座（78 层、DSA + IndexShare），变化全部来自 post-training。',
    why: '同一套结构，DeepSWE v1.1 从 GLM-5.2 的 46.2% 到 66.9%；官方明确这些增益全部来自 post-training，不是新的 Attention。',
  },
  'glm-53-flash': {
    what: '这是一个重新设计的基座，和 GLM-5.3 的 post-training 更新是两回事：45 层里 34 层是线性注意力、11 层是稀疏注意力，纵向加入 mHC，并支持视觉输入。',
    why: '线性注意力层维护的是固定状态，稀疏层负责回看历史。官方博客给出的架构对比是 KV Cache 比 GLM-5.3 小 4.4 倍。',
    caveat: '4.4 倍是官方的架构平均比较，没有统一硬件和负载，不等于端到端加速。',
  },
  'qwen38-flash-next': {
    what: '三处同时改：注意力层换成 QSA（按 micro-block 稀疏读取，预算 2048 个 token）；residual 加宽成 4 路并用门控读写（GR）；第 2 层加入 51B 的 N-gram 查表嵌入。',
    why: '48 层里 36 层是 GDN，只有 12 层 QSA 需要读历史。官方论文称它的训练 FLOPs 约为 397B 前代的 1/9。',
    caveat: '1/9 是综合比较（激活参数和训练 token 也各约 1/3），不能全归因于 QSA。',
  },
  'qwen38-27b': {
    what: '沿用 Qwen3.5 的骨架——每 3 层 GDN 配 1 层 Gated Attention，共 64 层——但 FFN 是 Dense 的，没有专家路由。',
    why: '27B 参数全部参与每个 token 的计算，是 GDN 混合栈的 Dense 形态，面向本地部署。',
    caveat: '原生上下文是 262,144 token，1M 是扩展用法。',
  },
  'deepseek-v4-flash-vision-exp': {
    what: '在 V4-Flash 的架构上加了一个视觉编码器并继续训练，获得视觉理解能力；同一个 checkpoint 里还带着 DSpark 的草稿路径。',
    why: '注意力部分和 V4-Flash 相同，所以缓存口径不变；官方表里文本任务与 V4-Flash-0731 相当，提升集中在多模态 Agent 任务。',
    caveat: 'CSA / HCA 是本目录按 config 做的归类，官方称它为 “DFlash attention”。',
  },
  'deepseek-v41-flash': {
    what: '把模型拆成 20 层因果 Encoder 加 20 层 Decoder（CED）：Encoder 的最终状态生成一份 Global KV，所有 Decoder 层共用；注意力升级为 CSA2，并加入 196B 的 Engram 查表记忆和 DSpark 草稿解码。',
    why: 'KV 的优化从“每层内部压缩”推进到“跨层共享一份”：官方给出的 Global KV 是每 token 890 字节，Prefill 只激活 8B、Decode 激活 16B。',
    caveat: '890 字节只算 Global KV，不含滑动窗口、索引和运行时开销。',
    headline: ['ced', 'csa2'],
  },
  'nemotron-35-super-vl': {
    what: '语言主干由 Nemotron 3 Super Base 初始化，结构不变（Mamba-2、MoE 与注意力层交错）；新接入 C-RADIO 视觉编码器，图像、文档页和视频帧与文本共用同一个上下文窗口。',
    why: '变化主要在训练和视觉扩展，不是新的序列混合机制：88 个 block 里 40 个 Mamba-2、40 个 MoE、8 个注意力。',
    caveat: 'GQA 是本目录按 32 个 Q 头共享 2 个 KV 头做的归类，官方没有用这个名称。',
  },
  'deepseek-v41-flash-1017': {
    what: '架构没有变：config.json 与 DeepSeek-V4.1-Flash 逐字节相同，变化来自后续训练（官方称用带自反馈的强化学习提升端到端项目开发）。',
    why: '同一套结构下，DeepSWE v1.1 从 74.2% 到 77%，Terminal-Bench 4.0 从 31.2% 到 42.3%；和前代的差别在权重，不在结构。',
    caveat: '模型卡没有重新列出参数量，目录不从前代照抄。',
  },
  'minimax-m31-flash': {
    what: '保留 M3 的 MoE 主干和规模，把最前面三层 full attention 也换成 MSA，于是 60 层全部是稀疏注意力；草稿解码改用 DSpark，训练时做量化感知训练（QAT）。',
    why: '每个 token 只读 16 个 128-token 的历史块加上当前局部块；草稿头随权重一起发布，需要兼容的 serving 实现才能启用。',
  },
  'mistral-large-4': {
    what: '一个约 1T 参数的新基座：72 层全部使用 DeepSeek Sparse Attention，每个查询只读 2,048 个关键 token；后半段有 9 层直接复用第 35 层的 KV（YOCO 共享）。',
    why: '技术报告记录了它的来路：先从激进的 KV 压缩设计改回 full attention，再适配 DSA。每个 token 激活 49B 参数，checkpoint 内含 DSpark 草稿头。',
    caveat: 'MLA 是本目录按 config 字段做的归类，报告没有明说发布的模型仍是 MLA。',
    headline: ['dsa', 'kv-sharing'],
  },
  'kimi-k31-pro': {
    what: '由 Kimi K3 post-train 而来：93 层里的 24 个 Gated MLA 层换成了 Gated DSA（稀疏读取，Top-K 2048），69 层 KDA 不变。',
    why: '原来读全部历史的那部分层也变成先选后读；规模与 Kimi K3 相同，都是 2.8T 总参数、104B 激活。',
    caveat: '能力提升同时来自 post-training 和注意力层替换，不能单项归因。',
  },
  'qwen4-35b-a3b': {
    what: '把 Qwen3.8-Flash-Next 那套结构（GDN + QSA、GR、N-gram 查表嵌入）放进一个小得多的模型：40 层，30 层 GDN 加 10 层 QSA，原生支持 1M 上下文。',
    why: '参数分四项读：35B 主干里每个 token 激活 3B，另有 20B 的 N-gram 嵌入和 2B 的 MTP 头——它们是不同口径，不能相加成一个“总量”。',
  },
}

/**
 * Short map label and what `predecessorId` means for the entry (default `'successor'`). The kind is read from the
 * entry's own text, quoted in the trailing comment.
 */
export const MODEL_MAP_META: Record<string, { mapLabel: string; predecessorKind?: PredecessorKind }> = {
  'llama3-70b': { mapLabel: 'Llama 3 70B' },
  'deepseek-v3': { mapLabel: 'V3' },
  'deepseek-v32': { mapLabel: 'V3.2-Exp' }, // "在 MLA 上加入 Lightning Indexer"
  'deepseek-v4-pro': { mapLabel: 'V4' },
  'deepseek-v4-flash-vision-exp': { mapLabel: 'V4-Flash-Vision', predecessorKind: 'variant' }, // "builds on the DeepSeek-V4-Flash architecture" + vision
  'deepseek-v41-flash': { mapLabel: 'V4.1-Flash' },
  'deepseek-v41-flash-1017': { mapLabel: 'V4.1-Flash-1017', predecessorKind: 'refresh' }, // "a minor update"; config byte-identical
  'qwen3-235b': { mapLabel: 'Qwen3' },
  'qwen35-397b': { mapLabel: 'Qwen3.5' },
  'qwen38-flash-next': { mapLabel: 'Qwen3.8-Flash-Next', predecessorKind: 'new-base' }, // 125B design compared against the 397B flagship
  'qwen38-27b': { mapLabel: 'Qwen3.8-27B', predecessorKind: 'variant' }, // "built on the architectural foundation of Qwen3.5", Dense 27B
  'qwen4-35b-a3b': { mapLabel: 'Qwen4-35B', predecessorKind: 'variant' }, // same mechanisms at 35B; compared against the 125B model
  'kimi-k2': { mapLabel: 'Kimi K2' },
  'kimi-k3': { mapLabel: 'Kimi K3' },
  'kimi-k31-pro': { mapLabel: 'Kimi K3.1 Pro' }, // "post-trained from Kimi K3" + attention layers replaced
  'glm-45': { mapLabel: 'GLM-4.5' },
  'glm-5': { mapLabel: 'GLM-5' },
  'glm-52': { mapLabel: 'GLM-5.2' },
  'glm-53': { mapLabel: 'GLM-5.3', predecessorKind: 'refresh' }, // "沿用 GLM-5.2 base model"; gains from post-training
  'glm-53-flash': { mapLabel: 'GLM-5.3-Flash', predecessorKind: 'new-base' }, // "New base + Hybrid Attention"
  'minimax-m3': { mapLabel: 'M3' },
  'minimax-m31-flash': { mapLabel: 'M3.1 Flash' }, // "retains M3’s core mixture-of-experts architecture", layers changed
  'gemma4-31b': { mapLabel: 'Gemma 4 31B' },
  'gemma4-26b': { mapLabel: 'Gemma 4 26B MoE' },
  'gemma4-12b': { mapLabel: 'Gemma 4 12B' },
  'mistral-small-4': { mapLabel: 'Small 4' },
  'mistral-medium-35': { mapLabel: 'Medium 3.5' },
  'mistral-large-4': { mapLabel: 'Large 4' },
  'nemotron-3-super': { mapLabel: 'Nemotron 3 Super' },
  'nemotron-35-super-vl': { mapLabel: 'Nemotron 3.5 VL' }, // "语言主干由 Nemotron 3 Super Base 初始化"
}

const NOTHING: { introduced: TermId[]; removed: TermId[] } = { introduced: [], removed: [] }

/**
 * Reviewed overrides of the term-set diff, per model and axis, against the model's default baseline.
 * Every row here is pinned (together with the computed rows) in `src/lib/evolution/axisDiff.test.ts`.
 */
export const AXIS_DELTAS: Record<string, Partial<Record<AxisId, AxisDelta>>> = {
  'deepseek-v32': {
    training: { status: 'changed', note: '这条记录对应 V3.2-Exp checkpoint，训练项写的是为稀疏 Attention 做的适配。' },
  },
  'qwen35-397b': {
    topology: { status: 'changed', note: '仍是 Decoder-only，但层编排变成了每 3 层 GDN 配 1 层 Gated Attention。' },
    input: { status: 'new', badge: 'Vision', note: '新增 Vision Encoder。' },
  },
  'glm-52': {
    attention: { status: 'changed', badge: 'IndexShare', ...NOTHING, note: 'DSA 之上新增 IndexShare：跨层复用 indexer 相关计算。' },
  },
  'kimi-k3': {
    input: { status: 'new', badge: 'Vision', note: '新增视觉输入。' },
    ffn: { status: 'changed', badge: 'LatentMoE', note: 'MoE 改为 Stable LatentMoE，路由专家的配置也不同。' },
    training: { status: 'changed', note: '训练项从 MuonClip 换成了 MXFP4 / MXFP8 量化感知训练。' },
  },
  'glm-53': {
    attention: { status: 'same', ...NOTHING, note: '沿用 GLM-5.2 的 DSA + IndexShare；前代条目只是没有单独打 Sparse Indexer 标签。' },
    training: { status: 'changed', badge: 'Post-training', note: '官方明确所有增益来自 post-training；前代条目没有披露训练项。' },
  },
  'glm-53-flash': {
    input: { status: 'new', badge: 'Vision', note: '新基座支持视觉输入。' },
    training: { status: 'changed', note: '新基座用多模态语料重新预训练，不是在 GLM-5.3 上继续训练。' },
  },
  'qwen38-27b': {
    ffn: { status: 'changed', badge: 'Dense FFN', note: 'FFN 从 MoE 换成 Dense，没有专家路由。' },
  },
  'deepseek-v4-pro': {
    training: { status: 'changed', note: '训练项变为 Muon 优化器与 FP4 / FP8 混合精度。' },
  },
  'deepseek-v4-flash-vision-exp': {
    input: { status: 'new', badge: 'Vision', note: '在 V4-Flash 架构上新增 Vision Encoder。' },
    training: { status: 'changed', note: '加入视觉模块后继续训练。' },
  },
  'deepseek-v41-flash': {
    residual: { status: 'changed', badge: 'Single-Pass mHC', note: 'mHC 修订为 Single-Pass mHC。' },
    training: { status: 'changed', note: '训练项变为 FP4 的 Global KV 与新的多模态预训练。' },
  },
  'deepseek-v41-flash-1017': {
    topology: { status: 'same', ...NOTHING, note: 'config.json 与前代逐字节相同；Cross-layer KV Sharing 只是本条目没有重复打的标签。' },
    training: { status: 'changed', badge: 'Post-training', note: '提升来自后续训练（reinforcement learning with self-feedback）。' },
  },
  'nemotron-35-super-vl': {
    input: { status: 'new', badge: 'Vision', note: '新接入 C-RADIO Vision Encoder。' },
    training: { status: 'changed', note: '由 Nemotron 3 Super Base 初始化后分阶段继续训练。' },
  },
  'minimax-m31-flash': {
    attention: { status: 'changed', badge: 'MSA all layers', ...NOTHING, note: '最前面三个 full-attention 层也改为 MSA，全部层都是稀疏注意力。' },
  },
  'kimi-k31-pro': {
    training: { status: 'changed', badge: 'Post-training', note: '在 Kimi K3 上做大规模 joint reinforcement learning post-training。' },
  },
}
