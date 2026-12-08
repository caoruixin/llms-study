import type { ArchitectureTerm, MechanismId, TermId } from './architectureTypes'
const hf = 'https://huggingface.co/'
const term = (id: TermId, short: string, english: string, chinese: string, explanation: string, sourceUrl: string): ArchitectureTerm => ({ id, short, english, chinese, explanation, sourceUrl })
export const TERMS: Record<TermId, ArchitectureTerm> = {
  mha: term('mha', 'MHA', 'Multi-head Attention', '多头注意力', '每个 Query head 使用独立的 Key / Value head；历史 K/V 随 token 增长。', 'https://arxiv.org/abs/1706.03762'),
  mqa: term('mqa', 'MQA', 'Multi-query Attention', '多查询注意力', '多个 Query heads 共享一组 K/V；各自计算 Attention Weights 与 Head Output。', 'https://arxiv.org/abs/1911.02150'),
  gqa: term('gqa', 'GQA', 'Grouped-query Attention', '分组查询注意力', 'Query heads 分组共享 K/V；共享缓存不等于共享权重或输出。', 'https://arxiv.org/abs/2305.13245'),
  mla: term('mla', 'MLA', 'Multi-head Latent Attention', '多头潜在注意力', '缓存低维 latent 与解耦的 RoPE key；内容打分可吸收投影矩阵，避免重建整套 K/V。', 'https://arxiv.org/abs/2405.04434'),
  dsa: term('dsa', 'DSA', 'DeepSeek Sparse Attention', 'DeepSeek 稀疏注意力', '独立 Indexer Heads 汇总得分；所有 Main Heads 共享所选 token，但分别计算主 Attention。', hf + 'deepseek-ai/DeepSeek-V3.2-Exp'),
  qsa: term('qsa', 'QSA', 'Qwen Sparse Attention', 'Qwen 稀疏注意力', '在 micro-block 粒度筛选，再读取选中块内的 token K/V；未完成的 causal tail 单独处理。', hf + 'Qwen/Qwen3.8-Flash-Next'),
  msa: term('msa', 'MSA', 'MiniMax Sparse Attention', 'MiniMax 稀疏注意力', '每个 GQA Group 使用 Block Max Score 选择历史块；组内共享选择，始终保留 Local Block。', hf + 'MiniMaxAI/MiniMax-M3'),
  swa: term('swa', 'SWA', 'Sliding Window Attention', '滑动窗口注意力', '仅保留并读取最近窗口；超出窗口的细节需要其他全局层或记忆路径承接。', 'https://arxiv.org/abs/2310.06825'),
  csa: term('csa', 'CSA', 'Compressed Sparse Attention', '压缩稀疏注意力', 'Shared KV MQA；重叠加权压缩与稀疏摘要选择，加上局部窗口；历史摘要仍随长度增长。', hf + 'deepseek-ai/DeepSeek-V4-Flash'),
  hca: term('hca', 'HCA', 'Heavily Compressed Attention', '高度压缩注意力', 'Shared KV MQA；更高比例、无重叠的加权压缩；全部合格摘要与局部窗口共同参与。', hf + 'deepseek-ai/DeepSeek-V4-Flash'),
  gdn: term('gdn', 'GDN', 'Gated DeltaNet', '门控 DeltaNet', '用标量遗忘门衰减旧状态，再按预测误差写入；状态矩阵大小不随序列长度增长。', 'https://arxiv.org/abs/2412.06464'),
  kda: term('kda', 'KDA', 'Kimi Delta Attention', 'Kimi Delta 注意力', '以逐通道遗忘门控制固定状态矩阵的保留与更新；混合栈中的 MLA 层仍有增长的 KV。', 'https://arxiv.org/abs/2510.26692'),
  csa2: term('csa2', 'CSA2', 'Compressed Sparse Attention 2', '第二代压缩稀疏注意力', 'Full / Reindex / Reuse 是静态层模式：共享 KV、重算索引或连同 Top-K 一起复用。', hf + 'deepseek-ai/DeepSeek-V4.1-Flash'),
  ced: term('ced', 'CED', 'Causal Encoder-Decoder', '因果编码器—解码器', 'Encoder 仍遵循因果约束；最终 Encoder states 生成全局 KV，供 Decoder 层共享。', hf + 'deepseek-ai/DeepSeek-V4.1-Flash'),
  rope: term('rope', 'RoPE', 'Rotary Position Embedding', '旋转位置编码', '旋转 Q/K 的指定维度，使打分包含相对位置信息。', 'https://arxiv.org/abs/2104.09864'),
  moe: term('moe', 'MoE', 'Mixture of Experts', '混合专家', '每 token 只激活部分专家；激活参数关联计算量，全量权重仍需存储。', 'https://arxiv.org/abs/2401.06066'),
  mtp: term('mtp', 'MTP', 'Multi-token Prediction', '多 token 预测', '训练时引入后续 token 的预测任务；是否以预测头进行 speculative decoding 取决于推理实现。', 'https://arxiv.org/abs/2412.19437'),
  dspark: term('dspark', 'DSpark', 'DSpark Speculative Decoding', 'DSpark 投机解码', '半自回归生成草稿，再按置信度调度验证；收益依赖草稿接受率及执行开销。', hf + 'deepseek-ai/DeepSeek-V4.1-Flash'),
  engram: term('engram', 'Engram', 'Engram Conditional Memory', '条件记忆', '基于 token 查表的模型参数，与每请求增长的 KV Cache 属于不同存储对象。', hf + 'deepseek-ai/DeepSeek-V4.1-Flash'),
  ngram: term('ngram', 'N-gram Embedding', 'N-gram Embedding', '相邻 token 组合的查表嵌入', '将短 token 组合映射到学习得到的表项；可通过 Host Memory offload 扩大参数容量。', hf + 'Qwen/Qwen3.8-Flash-Next'),
  gr: term('gr', 'GR', 'Gated Residual', '门控残差', '对加宽的 residual streams 做逐元素 Read gate 与逐分支 Write gate。', hf + 'Qwen/Qwen3.8-Flash-Next'),
  mhc: term('mhc', 'mHC', 'Manifold-Constrained Hyper-Connections', '流形约束超连接', '对多条 residual streams 的混合施加约束，以改善深层信号传播。', 'https://arxiv.org/abs/2512.24880'),
  attnres: term('attnres', 'AttnRes', 'Attention Residuals', '注意力残差', '沿网络深度选择性聚合较早层的表征；与 token 时间轴上的 Attention 是不同方向。', hf + 'moonshotai/Kimi-K3'),
  ssm: term('ssm', 'SSM', 'State Space Model', '状态空间模型', '维护递归状态的另一类序列模型；Mamba 的状态更新不等同于 GDN / KDA 的 delta rule。', 'https://arxiv.org/abs/2405.21060'),
  'kv-sharing': term('kv-sharing', 'Cross-layer KV Sharing', 'Cross-layer KV Sharing', '跨层共享 KV', '多层引用同一份历史 KV，降低沿层维度重复存储的开销。', hf + 'deepseek-ai/DeepSeek-V4.1-Flash'),
  state: term('state', 'Recurrent State', 'Recurrent State', '递归状态', '每个请求持有可更新状态；固定形状不代表可无损保留任意长历史。', 'https://arxiv.org/abs/2412.06464'),
  indexer: term('indexer', 'Sparse Indexer', 'Sparse Indexer', '稀疏索引器', '用较便宜的打分寻找主 Attention 的候选历史；需单独计入索引计算和存储。', hf + 'deepseek-ai/DeepSeek-V3.2-Exp'),
}
export const MECHANISMS: MechanismId[] = ['mha', 'mqa', 'gqa', 'mla', 'dsa', 'qsa', 'msa', 'swa', 'csa', 'hca', 'gdn', 'kda', 'csa2']
export function isMechanism(value: string | null): value is MechanismId { return MECHANISMS.includes(value as MechanismId) }

// One plain-Chinese line per term, shown in the Term popover under the formal explanation.
// Each gloss only rephrases that term's `explanation` above: no new facts and no numbers.
export const TERM_PLAIN: Partial<Record<TermId, string>> = {
  mha: '每个头都存自己的一套 K/V，历史越长，缓存越大。',
  mqa: '所有头共用一组 K/V，但各自算各自的注意力。',
  gqa: '几个头合用一组 K/V：省下的是缓存，每个头的注意力仍然各算各的。',
  mla: '缓存里只放一个低维的压缩向量和一小段位置 key，不存完整的 K/V。',
  dsa: '先用索引头给历史打分，只把选中的 token 交给主 Attention 去读。',
  qsa: '按小块挑选历史，再读选中块里的 token；还没凑满一块的尾部单独处理。',
  msa: '按块给历史打分并选块，同组的头共用选择，当前所在的局部块始终保留。',
  swa: '只保留并读取最近的一个窗口；更早的细节要靠别的层或记忆路径。',
  csa: '把历史压成摘要再稀疏挑选，同时保留一个局部窗口；摘要仍会随长度变多。',
  hca: '用更高的比例压缩历史，全部合格的摘要和局部窗口一起参与。',
  gdn: '不存逐 token 的 KV，而是维护一个大小固定的状态：先衰减旧内容，再按预测误差写入。',
  kda: '同样维护固定大小的状态，但每个通道有自己的遗忘门；混合栈里的 MLA 层仍有会增长的 KV。',
  csa2: '层与层不再各存一份：有的层共享 KV，有的重算索引，有的连选出的 Top-K 也一起复用。',
  ced: 'Encoder 仍按因果顺序处理，它最后的状态生成一份全局 KV，供 Decoder 各层共用。',
  rope: '把位置信息做成对 Q/K 的旋转，打分时自然带上相对位置。',
  moe: '每个 token 只用到一部分专家：计算量看激活参数，存储仍要放下全部权重。',
  mtp: '训练时顺带学习预测后面几个 token；推理时是否用它来加速，要看具体实现。',
  dspark: '先起草一段 token，再按置信度去验证；能快多少取决于草稿被接受的比例。',
  engram: '按 token 查表得到的模型参数，属于权重，不是每个请求都会变大的 KV Cache。',
  ngram: '把相邻 token 的组合映射到查表项；表可以放在主机内存里来扩大容量。',
  gr: '把 residual 加宽成多路：读的时候逐元素设门，写回时逐分支设门。',
  mhc: '让多条 residual 流互相混合，并给混合加上约束，帮助信号传过很深的网络。',
  attnres: '沿层的深度方向，有选择地把较早层的表征聚合进来；它不是 token 之间的注意力。',
  ssm: '另一类靠递归状态记住历史的序列模型；Mamba 的更新方式和 GDN / KDA 不一样。',
  'kv-sharing': '多层引用同一份历史 KV，不必每层各存一份。',
  state: '每个请求带着一个不断更新的状态；形状固定，不代表能无损记住任意长的历史。',
  indexer: '用便宜的打分先找出候选历史，再交给主 Attention；索引本身的计算和存储要另算。',
}

// Background concepts a learner needs before the mechanisms above. Deliberately NOT part of TERMS / TermId:
// TERMS feeds the catalog's Architecture-feature filter, and MechanismId is coupled to the Attention lab engine.
export type ConceptId =
  // Attention basics, taught step by step in the Guided lesson of the Attention tab.
  | 'query' | 'key' | 'value' | 'attention-head' | 'dot-product' | 'softmax' | 'causal-mask' | 'attention-weight'
  // Used by chapters 2 and 3 of the Guided lesson.
  | 'latent' | 'sliding-window' | 'state-matrix'
  | 'kv-cache' | 'prefill' | 'decode' | 'total-active' | 'moe-router' | 'rmsnorm' | 'pre-norm' | 'swiglu' | 'rope-basics' | 'low-bit' | 'qat' | 'ablation' | 'draft-head' | 'linear-attention' | 'context-window' | 'top-k'
export interface ArchitectureConcept {
  id: ConceptId
  english: string
  chinese: string
  explanation: string
}
const concept = (id: ConceptId, english: string, chinese: string, explanation: string): ArchitectureConcept => ({ id, english, chinese, explanation })
export const CONCEPTS: Record<ConceptId, ArchitectureConcept> = {
  query: concept('query', 'Query (Q)', '查询向量', '一个 token 在注意力里「提问」用的向量，表示它想从别的 token 那里找什么。由 token 向量乘一个学出来的矩阵 W_Q 得到。'),
  key: concept('key', 'Key (K)', '键向量', '每个 token 拿出来「被匹配」的向量，表示它能被什么样的提问找到。提问的 Query 和每个 token 的 Key 做点积，得到分数。'),
  value: concept('value', 'Value (V)', '值向量', '每个 token 真正交出去的内容。分数只决定权重；最后被加权求和、写进输出的是 Value，不是 Key。'),
  'attention-head': concept('attention-head', 'Attention Head', '注意力头', '一套独立的 W_Q / W_K / W_V，按自己的方式算一遍注意力。一层里有多个 head 同时计算，各自关注不同的关系，输出拼接后再经 Wᴼ 合成一个向量。'),
  'dot-product': concept('dot-product', 'Dot Product', '点积', '两个一样长的向量，对应位置相乘再全部加起来，得到一个数。两个向量方向越一致、数值越大，这个数越大；注意力用它给「提问」和「被找」的匹配程度打分。'),
  softmax: concept('softmax', 'Softmax', '归一化指数函数', '把一排任意大小的分数变成一排 0 到 1 之间、加起来等于 1 的数：分数越高占的份额越大，分数为 −∞ 的份额正好是 0。'),
  'causal-mask': concept('causal-mask', 'Causal Mask', '因果掩码', '生成文字的模型不能读还没写出来的词。因果掩码把每个 token 之后的位置的分数改成 −∞，所以它只能看自己和前面的 token。'),
  'attention-weight': concept('attention-weight', 'Attention Weight', '注意力权重', 'Softmax 之后的那排数：一个 token 把注意力分给每个可见 token 的比例，加起来等于 1。权重越大，那个 token 的 Value 在输出里占得越多。'),
  'kv-cache': concept('kv-cache', 'KV Cache', 'KV 缓存', '生成时把每个已处理 token 的 Key / Value 存下来，后面的 token 直接读取，不必重算。它是每个请求自己的运行时状态，通常随上下文变长而变大。'),
  prefill: concept('prefill', 'Prefill', '预填充', '把已有的输入一次性送进模型、建立缓存的阶段；输入里的各个位置可以并行计算。'),
  decode: concept('decode', 'Decode', '逐 token 解码', '在已有缓存的基础上一次处理一个新 token 的阶段：先把它的 K/V 追加进缓存，再让它读取缓存（包括它自己刚写入的那一条）。'),
  latent: concept('latent', 'Latent Vector', '潜在向量', '把一个长向量先投影成短得多的向量再保存，这个短向量就叫 latent；需要时再用另一个矩阵把它升回原来的长度。存 latent 比存原向量省空间。'),
  'sliding-window': concept('sliding-window', 'Sliding Window', '滑动窗口', '只保留最近固定数量的 token：每来一个新 token，最旧的那个就被移出窗口。窗口之外的内容不再能被直接读到。'),
  'state-matrix': concept('state-matrix', 'State Matrix', '状态矩阵', '一张大小固定的表，用来累积到目前为止所有 token 留下的信息。每来一个 token 就更新这张表，而不是往缓存里追加一条。'),
  'total-active': concept('total-active', 'Total vs Active Parameters', '总参数与激活参数', '总参数是需要存储和加载的全部权重；激活参数是处理一个 token 时真正参与计算的那一部分。Dense 模型两者相同，MoE 模型的激活参数只是总参数的一部分。'),
  'moe-router': concept('moe-router', 'MoE Expert / Router', '专家与路由器', 'MoE 把前馈层拆成许多并列的专家子网络；路由器为每个 token 打分并挑出少数几个专家来计算，其余专家这一步不参与。'),
  rmsnorm: concept('rmsnorm', 'RMSNorm', '均方根归一化', '只按向量的均方根做缩放、不减均值的归一化，比 LayerNorm 计算更简单，是现代 LLM 常用的归一化方式。'),
  'pre-norm': concept('pre-norm', 'Pre-Norm', '前置归一化', '先归一化，再进入注意力或前馈子层，residual 主路上不放归一化，深层网络通常更容易稳定训练。原始 Transformer 用的是加完 residual 再归一化的 Post-Norm。'),
  swiglu: concept('swiglu', 'SwiGLU', '门控前馈激活', '一种带门控的前馈层写法：一路经过 Swish 激活后与另一路相乘。许多现代 LLM 用它替换原始 Transformer 的 ReLU 前馈层。'),
  'rope-basics': concept('rope-basics', 'RoPE Basics', '旋转位置编码入门', '不把位置加到输入上，而是按位置把 Query 和 Key 的向量旋转一个角度；两个 token 之间的打分因此取决于它们的相对距离。'),
  'low-bit': concept('low-bit', 'FP8 / Low-bit Formats', 'FP8 与低比特格式', '用 8 位甚至 4 位的浮点格式（FP8、FP4，以及 MXFP、NVFP 等变体）表示权重或激活，占用的存储和带宽更小；需要硬件与推理 kernel 支持，并控制精度损失。'),
  qat: concept('qat', 'Quantization-aware Training (QAT)', '量化感知训练', '训练时就模拟低比特量化带来的误差，让模型学会适应；这样得到的低精度权重，通常比训练完再量化的损失更小。'),
  ablation: concept('ablation', 'Ablation', '消融实验', '只去掉或替换一个模块、其余条件保持不变，再比较结果，用来判断这个模块本身的贡献。整模型对比做不到这一点，因为数据、训练和结构同时在变。'),
  'draft-head': concept('draft-head', 'Speculative Decoding / Draft Head', '投机解码与草稿头', '先用一个便宜的草稿头（或小模型）一次猜出几个 token，再由主模型验证，猜对的直接采用。加速多少取决于草稿被接受的比例。'),
  'linear-attention': concept('linear-attention', 'Linear Attention', '线性注意力', '不为每个历史 token 保留一条 KV，而是把历史累积进一个固定大小的状态；每步的计算和存储不随上下文变长，代价是无法逐条精确回看历史。'),
  'context-window': concept('context-window', 'Context Window', '上下文窗口', '模型一次能处理的 token 数上限，输入和已生成的输出都算在内。窗口越大，需要保存或读取的历史越多。'),
  'top-k': concept('top-k', 'Top-k', '取前 k 个', '按分数排序后只保留最高的 k 个。在稀疏注意力里指只读取得分最高的 k 个历史 token 或块；在 MoE 里指每个 token 选用的专家数。'),
}
export const CONCEPT_IDS = Object.keys(CONCEPTS) as ConceptId[]
