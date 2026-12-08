// The seven teaching beats of the Evolution tab: a READING ORDER through the catalog, not a causal history.
// Each beat's text must stay consistent with what its exemplar entries state (numbers are checked against them in
// `src/lib/evolution/storyline.test.ts`); mechanisms are referenced by TermId, models by catalog id.
import type { MechanismId, TermId } from './architectureTypes'

export interface StoryBeat {
  id: string
  /** English title (label) and Chinese title (explanation). */
  english: string
  title: string
  /** Problem / idea / trade-off: one plain Chinese sentence or two each. */
  problem: string
  idea: string
  tradeoff: string
  /** Other models that list any of these terms get a light highlight. */
  terms: TermId[]
  /** Curated models, strongly highlighted, in reading order. */
  exemplarIds: string[]
  /** "Start with · 先看这个" — must be one of the exemplars. */
  startId: string
  /** Optional hand-off into the Attention lab. */
  lab?: { mechanism: MechanismId; compare?: MechanismId }
}

export const STORY_BEATS: StoryBeat[] = [
  {
    id: 'baseline',
    english: 'Modern baseline',
    title: '现代基线',
    problem: '经典 Transformer 用正弦位置编码、Post-Norm 和每个头各存一份的 K/V；上下文一长，缓存就按头数成倍增长。',
    idea: '现代开放模型把这几件换成了一套默认件：只留 Decoder，RoPE 旋转位置，在子层输入处做 RMSNorm（Pre-Norm），多个 Query 头分组共享 K/V（GQA）。Llama 3 70B 是 64 个 Query 头配 8 个 KV 头。',
    tradeoff: '共享的是缓存，不是注意力权重——每个头仍然各算各的；K/V 也仍然随 token 一条条增长，这正是后面几步要解决的事。',
    terms: ['gqa'],
    exemplarIds: ['llama3-70b', 'qwen3-235b', 'glm-45', 'mistral-medium-35'],
    startId: 'llama3-70b',
    lab: { mechanism: 'mha', compare: 'gqa' },
  },
  {
    id: 'moe',
    english: 'MoE becomes the default',
    title: 'MoE 成为默认',
    problem: 'Dense FFN 里每个 token 都要走完全部参数，模型越大，每个 token 的计算就越贵。',
    idea: 'MoE 把 FFN 拆成很多专家，路由只为每个 token 挑少数几个。DeepSeek-V3 共 671B 参数，每个 token 只激活 37B。',
    tradeoff: '省的是计算，不是存储：全部权重仍然要放进内存，专家之间还多了通信开销。',
    terms: ['moe'],
    exemplarIds: ['deepseek-v3', 'qwen3-235b', 'kimi-k2', 'gemma4-26b'],
    startId: 'deepseek-v3',
  },
  {
    id: 'kv-compress',
    english: 'Compress the KV cache',
    title: '压缩 KV',
    problem: 'GQA 只是减少了 KV 头数，每个 token 在每一层仍要存完整维度的 K 和 V。',
    idea: 'MLA 改存一个低维 latent，再加一小段单独的 RoPE key；打分时把投影矩阵吸收进去，不必还原整套 K/V。DeepSeek-V3 每 token 每层缓存 512 + 64 = 576 个元素。',
    tradeoff: '缓存变小了，但仍然是每个 token 一条，随上下文线性增长；读的时候也还是要扫过全部历史。',
    terms: ['mla'],
    exemplarIds: ['deepseek-v3', 'kimi-k2', 'mistral-small-4'],
    startId: 'deepseek-v3',
    lab: { mechanism: 'gqa', compare: 'mla' },
  },
  {
    id: 'sparse-read',
    english: 'Read sparsely',
    title: '稀疏读取',
    problem: '上下文到了百万 token，每生成一个 token 都把全部历史读一遍，计算量撑不住。',
    idea: '先用一个便宜的 Indexer 给历史打分，只把最相关的一小部分交给主 Attention 读。DeepSeek-V3.2-Exp 每次读 top-2048 个 token；Qwen 的 QSA 和 MiniMax 的 MSA 则按块来挑。',
    tradeoff: '读得少了，存的没少：主 KV 仍要全部保留，还多出索引器自己的计算和存储。',
    terms: ['dsa', 'qsa', 'msa', 'indexer'],
    exemplarIds: ['deepseek-v32', 'glm-5', 'minimax-m3', 'qwen38-flash-next', 'mistral-large-4', 'kimi-k31-pro'],
    startId: 'deepseek-v32',
    lab: { mechanism: 'mla', compare: 'dsa' },
  },
  {
    id: 'shared-history',
    english: 'Compress and share history',
    title: '压缩并共享历史',
    problem: '稀疏读取之后，历史 KV 仍然是每个 token、每一层各存一份。',
    idea: 'DeepSeek-V4 把一段 token 压成一条摘要再存（CSA / HCA），只在最近的窗口里保留原始细节；V4.1-Flash 再让 Decoder 各层共用同一份 Global KV（CED / CSA2）。官方的架构对比里，V4-Pro 的 KV Cache 约为 V3.2 的 10%。',
    tradeoff: '摘要仍然随长度增长，只是慢得多；压缩掉的细节要靠局部窗口补回来。',
    terms: ['csa', 'hca', 'ced', 'csa2', 'kv-sharing'],
    exemplarIds: ['deepseek-v4-pro', 'deepseek-v41-flash', 'deepseek-v4-flash-vision-exp', 'mistral-large-4'],
    startId: 'deepseek-v4-pro',
    lab: { mechanism: 'csa', compare: 'hca' },
  },
  {
    id: 'fixed-state',
    english: 'Fixed-size state',
    title: '固定大小的状态',
    problem: '只要还在存 KV，缓存就会随上下文变长——压缩和稀疏只是让它长得慢一点。',
    idea: '换一种记法：这类层只维护一个固定大小的状态，每来一个 token 就更新一次，而不是追加一条。Qwen3.5 每 3 层 GDN 配 1 层注意力，Kimi K3 是 69 层 KDA 配 24 层 Gated MLA。',
    tradeoff: '状态大小固定，就不能无损记住任意长的历史，所以这些模型都是混合栈：留少数注意力层去精确回看。',
    terms: ['gdn', 'kda', 'ssm', 'state'],
    exemplarIds: ['qwen35-397b', 'kimi-k3', 'nemotron-3-super', 'glm-53-flash', 'qwen4-35b-a3b'],
    startId: 'qwen35-397b',
    lab: { mechanism: 'gdn', compare: 'kda' },
  },
  {
    id: 'beyond-attention',
    english: 'Beyond attention',
    title: '注意力之外',
    problem: '注意力不是唯一在变的地方：信息沿层深度怎么传、知识存在哪里、一次起草几个 token、图像怎么进来，都在改。',
    idea: '纵向上，mHC、GR、AttnRes 把单条 residual 换成多路或可选择的通道；输入侧，N-gram Embedding 和 Engram 用查表参数扩充容量（Qwen3.8-Flash-Next 是 51B 的表），Gemma 4 12B 让图像和音频不经独立编码器直接进入 Decoder；输出侧，MTP 和 DSpark 先起草几个 token 再验证。',
    tradeoff: '查表参数不占每个请求的 KV，却要另外存储；草稿头的加速取决于接受率和验证成本。',
    terms: ['mhc', 'gr', 'attnres', 'ngram', 'engram', 'mtp', 'dspark'],
    exemplarIds: ['qwen38-flash-next', 'deepseek-v4-pro', 'kimi-k3', 'deepseek-v41-flash', 'gemma4-12b'],
    startId: 'qwen38-flash-next',
  },
]

export const STORY_NOTE = 'Teaching narrative · 教学叙事，不是因果证明'
