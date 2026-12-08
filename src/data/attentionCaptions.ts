// Stage captions of the Attention Lab, one per mechanism × stage (13 × 6).
//
// Every caption speaks ONLY about the mechanism on screen, in the Guide's vocabulary (Q, K, V, score, mask, softmax,
// weights, output). Six family templates carry what the members share; `OVERRIDES` replaces a stage where a member
// differs. The text rephrases and specialises the audited records in attentionTheory.ts and the stage notes that
// shipped with Trace v2 — it adds no behaviour. Numbers quoted here (window 3, Top-2, α = 0.8 …) are the Lab's
// teaching fixture, the same values the trace computes with.
//
// Rules enforced by src/lib/attention/captions.test.ts:
//   · all 13 × 6 captions exist and are non-empty;
//   · a caption names no mechanism but its own, plus the bases listed in `CAPTION_BASES` ("和 MLA 一样…");
//   · `EMPTY_STAGES` matches the frames in which the scene has nothing to draw or highlight;
//   · a structure-only mechanism (CSA2) never speaks of a score, a weight or a value as computed or shown —
//     only inside an explicit 「不计算也不显示 …」 disclaimer.
//
// To add a mechanism: put it in a family (or write all six stages as overrides), list the stages that are empty for
// it, list any mechanism its captions legitimately build on, and add it to a `MECHANISM_GROUPS` entry.
import type { MechanismId } from './architectureTypes'

export type CaptionFamily = 'dense' | 'latent' | 'windowed' | 'sparse' | 'compressed' | 'recurrent'
/** Six strings, indexed by stage (0…5). */
export type StageCaptions = readonly [string, string, string, string, string, string]

export const CAPTION_FAMILY: Record<MechanismId, CaptionFamily> = {
  mha: 'dense', mqa: 'dense', gqa: 'dense',
  mla: 'latent',
  swa: 'windowed',
  dsa: 'sparse', qsa: 'sparse', msa: 'sparse',
  csa: 'compressed', hca: 'compressed', csa2: 'compressed',
  gdn: 'recurrent', kda: 'recurrent',
}

/** Mechanisms a caption may name besides its own: the base it is "the same as, except…". */
export const CAPTION_BASES: Partial<Record<MechanismId, readonly MechanismId[]>> = {
  dsa: ['mla'],
  qsa: ['gqa'],
  msa: ['gqa'],
}

/**
 * Stages in which a mechanism has nothing to do: the scene has no operation path and highlights no node.
 * The stage stays in the stage list (marked as empty) and stepping skips it.
 */
export const EMPTY_STAGES: Record<MechanismId, readonly number[]> = {
  mha: [2], mqa: [2], gqa: [2], mla: [2], swa: [2], hca: [2],
  dsa: [], qsa: [], msa: [], csa: [], csa2: [], gdn: [], kda: [],
}

const OUTPUT = '4 个 Head 的输出首尾相接（Concat）成一个 16 维向量，再乘 Wᴼ 投影回 4 维，这就是这一层的 Attention output。后面的 Residual、FFN 不在这个实验里。'
const GROUPED_OUTPUT = '4 个 Head 的输出先两两分组、每组各做一次投影（Grouped Output Projection），拼起来后再乘 Wᴼ，得到这一层的 Attention output。'

// What differs between the three dense members: how many K/V sets exist and which heads share them.
const DENSE: Record<'mha' | 'mqa' | 'gqa', { project: string; store: string; score: string; aggregate: string }> = {
  mha: {
    project: '它还要乘上 4 组 W_K / W_V：每个 Head 都有自己的一份 K 和 V。',
    store: '缓存有 4 行，每个 Head 一行，所以每来一个 token 要存 4 份 K/V。',
    score: '4 个 Head 读的是 4 行不同的 K，各自得到一行 weights。',
    aggregate: '4 个 Head 各读各的 V，各得各的输出。',
  },
  mqa: {
    project: 'K 和 V 只算一份：4 个 Head 共用同一组 W_K / W_V。',
    store: '缓存只有 1 行，4 个 Head 都读它，所以每来一个 token 只存 1 份 K/V。',
    score: '4 个 Head 读的是同一行 K，但各自的 Q 不同，所以 4 行 weights 并不相同。',
    aggregate: '4 个 Head 读的是同一份 V，但权重不同，所以 4 个输出仍然不同。',
  },
  gqa: {
    project: 'K 和 V 只算两份：H0·H1 共用 g0 这一组 W_K / W_V，H2·H3 共用 g1。',
    store: '缓存有 2 行（g0、g1），每来一个 token 存 2 份 K/V——比每个 Head 各存一份少一半。',
    score: 'H0·H1 读同一行 K（g0），H2·H3 读 g1；K 相同而 Q 不同，所以每个 Head 的 weights 仍然各不相同。',
    aggregate: '同组的两个 Head 读同一份 V，但权重不同，所以输出仍然不同：共享缓存不等于共享输出。',
  },
}
const NAME: Record<MechanismId, string> = { mha: 'MHA', mqa: 'MQA', gqa: 'GQA', mla: 'MLA', dsa: 'DSA', qsa: 'QSA', msa: 'MSA', swa: 'SWA', csa: 'CSA', hca: 'HCA', gdn: 'GDN', kda: 'KDA', csa2: 'CSA2' }

function dense(id: 'mha' | 'mqa' | 'gqa'): StageCaptions {
  const part = DENSE[id]
  return [
    `当前 token 的向量 x 分别乘上 4 个 Head 各自的 W_Q，得到 4 个 Q。${part.project}历史 token 的 K/V 已经在缓存里，不用重算，只有当前 token 需要新算。`,
    `把刚算出的 K/V 追加到缓存的最后一列。${part.store}从这一步起，当前 token 也能被读到——包括被它自己读到。`,
    `${NAME[id]} 不做筛选：因果 mask 允许看到的历史 K/V 全部都会被读取，所以这一步没有事情可做。`,
    `每个 Head 用自己的 Q 和它那一行缓存里的每个 K 做点积，再除以 √d，得到 score；还没出现的 token 被 mask 挡住（−∞）；最后 softmax 把一行 score 变成加起来等于 1 的 weights。${part.score}`,
    `每个 Head 按自己的 weights 对缓存里的 V 加权求和，得到这个 Head 的输出 O[h]：权重越大的 token，它的 V 在输出里占得越多。${part.aggregate}`,
    OUTPUT,
  ]
}

const FAMILY: Record<CaptionFamily, (id: MechanismId) => StageCaptions> = {
  dense: id => dense(id as 'mha' | 'mqa' | 'gqa'),
  latent: () => [
    '4 个 Head 仍然各算各的 Q。不同的是 K/V 这一侧：当前 token 不再算出完整的 K 和 V，只被压成一个低维的 latent 向量 c（这里是 2 维），外加一小段带位置信息的 RoPE key kᴿ。',
    '缓存里每个 token 只存 c 和 kᴿ 这一小份，而且只有 1 行，所有 Head 共用。完整的 K、V 并没有被存下来。',
    'MLA 不做筛选：因果 mask 允许看到的 latent 全部都会被读取，所以这一步没有事情可做。',
    'score 由两部分相加。内容分数：不必把 c 还原成完整的 K——把每个 Head 的上投影矩阵 Uₖ 提前「吸收」进 Q，直接和 c 做点积。位置分数：Q 的 RoPE 部分和 kᴿ 做点积。两者相加、缩放、加 mask，再 softmax 得到每个 Head 的 weights。',
    '每个 Head 先按 weights 对缓存里的 latent c 加权求和（仍然是 2 维），再乘自己的 Uᵥ 一次升回 4 维，得到 Head 输出。先求和再升维，就不用为每个历史 token 还原一份 V。',
    OUTPUT,
  ],
  windowed: () => [
    '和普通注意力的第一步一样：x 乘 4 个 Head 各自的 W_Q 得到 4 个 Q，再算出当前 token 的 K/V（这里是 2 组：H0·H1 共用 g0，H2·H3 共用 g1）。',
    '当前 token 的 K/V 先接入缓存，然后只保留最近的 3 个 token（窗口 W = 3）：更早的那一列被淘汰，从缓存里删掉。所以缓存不再随上下文变长，最多 3 列。',
    'SWA 不用挑选：窗口里剩下的 K/V 全部都读，窗口外的已经不在缓存里了。这一步没有事情可做。',
    '每个 Head 的 Q 只和窗口内的 K 打分（Q·K / √d），softmax 也只在这几个位置上归一化。窗口外的 token 没有 score，也就没有 weight。',
    '每个 Head 按 weights 对窗口内的 V 加权求和，得到 Head 输出。更早的信息这一层读不到，要靠别的层或其他记忆路径承接。',
    OUTPUT,
  ],
  sparse: () => ['', '', '', '', '', OUTPUT],
  compressed: () => [
    '4 个 Head 各算各的 Q。K/V 这一侧只算一个向量：同一个向量既当 K 也当 V（Shared KV），而且 4 个 Head 共用。',
    '',
    '',
    '',
    '每个 Head 按 weights 对读到的条目加权求和（条目本身就是 V），再做一次反向的位置旋转（inverse RoPE），得到 Head 输出。',
    GROUPED_OUTPUT,
  ],
  recurrent: () => [
    '这类机制没有逐 token 的 KV 缓存。当前 token 仍然为每个 Head 算出 q、k、v 三个向量（q 和 k 各自做了长度归一化），但 k、v 不会被存成一列，而是马上用来更新一个固定大小的状态矩阵 S。',
    '取出每个 Head 上一步留下的状态 S（4×4，大小永远不变）。之前所有 token 留下的信息都压在这张表里：列对应 key 的通道，行对应 value 的通道。这一步还没有衰减，也没有写入。',
    '',
    '用当前的 k 去查衰减后的状态，得到预测值 S̄k：如果状态已经记住了这个 key，预测就会接近 v。两者之差 r = v − S̄k 就是「还没记住的部分」。这一步还不用 q 读取。',
    '把没记住的部分写进去：ΔS = β · r · kᵀ（这里 β = 0.7），加到衰减后的状态上。预测得越准，写入就越少。4 个 Head 各自更新自己的 S。',
    '状态更新完之后才读取：每个 Head 的输出就是 S·q。这里没有对历史 token 的 softmax，也就没有一行 weights。4 个 Head 的输出 Concat 后乘 Wᴼ，得到 Attention output。',
  ],
}

const OVERRIDES: Partial<Record<MechanismId, Partial<Record<number, string>>>> = {
  dsa: {
    0: '主 Attention 这一侧和 MLA 一样：4 个 Head 各算各的 Q，当前 token 被压成 latent c 和 RoPE key kᴿ。',
    1: 'latent 追加进主缓存。另外还要为索引器单独存一份很小的 Indexer K（每个 token 2 个数）：它和主缓存是两份不同的存储，都要占内存。',
    2: '先挑，再读。索引器用自己的 2 个 Indexer Q（和主 Head 的 Q 不是一回事）给每个历史 token 的 Indexer K 打分：分数先过 ReLU，再按固定权重相加，取最高的 2 个 token（Top-2）。这份名单 4 个主 Head 共用。',
    3: '4 个主 Head 只在被选中的 token 上打分，算法和 MLA 相同（内容分数 + 位置分数），softmax 只在选中的位置上归一化。没被选中的 token 仍留在缓存里，只是这一步不读。',
    4: '每个 Head 按 weights 对选中 token 的 latent 加权求和，再乘 Uᵥ 升维得到 Head 输出。4 个 Head 读的是同一批 token，但权重各不相同。',
  },
  qsa: {
    0: '主 Attention 这一侧和 GQA 一样：4 个 Q，2 组 K/V（H0·H1 共用 g0，H2·H3 共用 g1）。',
    1: 'K/V 追加进主缓存。索引器另存一份 Indexer K：每凑满 4 个 token（一个 micro-block），就把这 4 个 key 平均成 1 个块 key；还没凑满的尾部先逐个存着。',
    2: '索引器用 4 个 Indexer Q 给每个完整的块打分（ReLU 后相加），选出分数最高的 1 个块（Top-1），块里的 4 个 token 全部要读。还没凑满一块的尾部 token 不参与打分，直接保留。这份名单 4 个主 Head 共用。',
    3: '4 个主 Head 只在「选中的块 + 尾部」这些 token 上做 Q·K 打分和 softmax，算法和 GQA 一样，只是读的范围变小了。',
    4: '每个 Head 按 weights 对这些 token 的 V 加权求和，得到 Head 输出。没选中的块仍在缓存里，这一步不读。',
  },
  msa: {
    0: '主 Attention 这一侧和 GQA 一样：4 个 Q，2 组 K/V（H0·H1 共用 g0，H2·H3 共用 g1）。',
    1: 'K/V 追加进主缓存；同时为索引器存一份逐 token 的 Indexer K（每个 token 2 个数），和主缓存分开记账。',
    2: '每个 KV 组有自己的一个 Indexer Q，各挑各的。历史按 2 个 token 一块来分，块的分数取块内 token 分数的最大值；每组保留 2 块：当前所在的 Local Block 一定保留，再加上分数最高的 1 个更早的块。同组的两个 Head 共用这份名单，两组的名单可以不同。',
    3: '每个主 Head 只在本组选中的块里做 Q·K 打分和 softmax：H0·H1 用 g0 的名单，H2·H3 用 g1 的名单。',
    4: '每个 Head 按 weights 对本组选中 token 的 V 加权求和，得到 Head 输出。没选中的块仍在缓存里，这一步不读。',
  },
  csa: {
    1: '当前 token 先进入局部窗口（只保留最近 3 个 token 的原样条目）。同时，每凑满 2 个 token，就把这一块和前一块一起加权压缩成 1 个摘要 C 存下来：历史不再逐 token 保存，而是每 2 个 token 留 1 个摘要。索引器也为每个摘要存一份小的 Indexer K。',
    2: '索引器用 2 个 Indexer Q 给已经完成的历史摘要打分（ReLU 后加权相加），选出分数最高的 1 个摘要（Top-1）；当前 token 自己所在的那一块不参与。4 个 Head 共用这个选择。',
    3: '每个 Head 的 Q 对两类条目打分：被选中的那个摘要，和局部窗口里的 token。softmax 的分母里还多了一项不对应任何 token 的 Sink，所以这一行权重加起来小于 1。',
  },
  hca: {
    1: '当前 token 先进入局部窗口（只保留最近 3 个 token 的原样条目）。每凑满 4 个 token，就把这一块加权压缩成 1 个摘要 C：压缩比更高，块与块之间不重叠。摘要的数量仍会随上下文慢慢变多。',
    2: 'HCA 没有索引器：所有已经完成的历史摘要都会被读取，不需要挑选，所以这一步没有事情可做。',
    3: '每个 Head 的 Q 对全部已完成的历史摘要（当前 token 所在的块不算）和局部窗口里的 token 打分。softmax 的分母里还多了一项不对应任何 token 的 Sink，所以这一行权重加起来小于 1。',
  },
  csa2: {
    0: '这里看的是 4 层之间怎么分工：只画结构，不计算任何数值。第一步，每一层都有自己的主 Q——这一点没有哪一层可以省。',
    1: 'Encoder 最后的状态生成一份全局 KV（Global KV），再由它生成索引用的 Indexer K。这两份各只存一次，4 层都引用同一份。另外每一层还各有一个自己的小局部窗口 KV，Reuse 层也不例外。',
    2: '三种层做的事不一样。Full 层（L1）：对全部历史做索引，选出 Top-K，同时留下一个候选池。Reindex 层（L2）：只在候选池里用自己的 Indexer Q 重新索引，得到新的 Top-K。Reuse 层（L3、L4）：什么都不重做，直接沿用最近一次的 Top-K。这里只画谁用了谁的结果。',
    3: '每一层用自己的主 Q 去读两处：选中的 Global KV，和自己的局部窗口 KV。这里只画谁读谁，不计算也不显示 score 和权重。',
    4: '每一层读取选中的 Global KV 和自己的局部窗口 KV。这里只画读取关系，不计算也不显示权重和数值；Global KV 由各层共享，所以不需要每层各存一份。',
    5: '每一层各自产生自己的 Attention output。Structure only：这里不计算也不显示输出向量。',
  },
  gdn: {
    2: '先遗忘一点：每个 Head 用一个数 α（这里是 0.8）把整个 S 等比例缩小，给新内容腾位置。',
  },
  kda: {
    2: '先遗忘一点：每个 key 通道有自己的 α（这里是 1、0.6、0.9、0.4），所以 S 的每一列按不同的比例缩小——有的通道几乎不忘，有的忘得快。',
  },
}

/** The six captions of a mechanism: its family's template with that mechanism's overrides applied. */
export function captionsOf(id: MechanismId): StageCaptions {
  const base = FAMILY[CAPTION_FAMILY[id]](id)
  const own = OVERRIDES[id] ?? {}
  return base.map((text, stage) => own[stage] ?? text) as unknown as StageCaptions
}

/** One line per variant and stage: where to look in the 2D diagram. Names no mechanism. */
export const DIAGRAM_HINTS: Record<'attention' | 'recurrent' | 'structural', StageCaptions> = {
  attention: [
    '左侧的线把 x[t] 送到 Cache 各行的行首（算 K/V）和 Score 各行的行首（算 Q）。',
    'Cache 里高亮的格子就是这一步新写入的；带虚线框的是被淘汰的。',
    'Route 一行从右往左读：Indexer Q 的分数汇到 Top-K，Top-K 的结果再送到各个 Head。',
    '虚线从缓存格连到同一列的权重格：线越粗越深、格里的条越长，权重越大（相对本行最大值）。',
    '实线表示按权重读取内容；每一行的结果汇到下面对应的 Head 输出。',
    '4 个 Head 输出 → Concat → Wᴼ → Attention output，自上而下。',
  ],
  recurrent: [
    '每一列是一个 Head。x[t] 送到每列顶部的 K / V，以及靠下的 Q。',
    'State 一行是每个 Head 的 4×4 状态矩阵，格子颜色越深数值越大。',
    'α 从上方作用到 State；对比上一步，State 的颜色整体变浅。',
    'State 和当前的 K / V 一起送到 Predict：得到预测和残差。',
    '唯一一条向上的线：Write 把 ΔS 写回 State（右侧的回环）。',
    '更新后的 State 和 Q 一起得到 Head 输出，再 Concat → Wᴼ → Attention output。',
  ],
  structural: [
    '每一行是一层。高亮的是每层自己的 Main Q。',
    '上面一排是所有层共享的存储；每层另有自己的局部窗口 KV。',
    'L1 从 Indexer K 选，L2 从候选池选，L3、L4 沿用 L2 的 Top-K。',
    '每层的 Main Q、局部窗口 KV 和共享的 Global KV 一起汇到 Top-K 这一格。',
    '连线和上一步相同：还是这三处汇到 Top-K 这一格。',
    '每层的结果从 Top-K 这一格送到最右侧的 Output。',
  ],
}

// ── Toolbar order: simplest first, grouped by the problem each mechanism solves ─────────────────────────────────
export interface MechanismGroup { id: string; label: string; chinese: string; members: readonly MechanismId[] }
export const MECHANISM_GROUPS: readonly MechanismGroup[] = [
  { id: 'baseline', label: 'Baseline', chinese: '基线：每个 Head 一套 K/V', members: ['mha'] },
  { id: 'share', label: 'Share K/V across heads', chinese: '多个 Head 共用 K/V', members: ['mqa', 'gqa'] },
  { id: 'compress-token', label: 'Store less per token', chinese: '每个 token 存得更少', members: ['mla'] },
  { id: 'window', label: 'Keep only a window', chinese: '只留最近的窗口', members: ['swa'] },
  { id: 'sparse', label: 'Read only what was selected', chinese: '只读挑中的历史', members: ['dsa', 'qsa', 'msa'] },
  { id: 'summaries', label: 'Compress history into summaries', chinese: '把历史压成摘要', members: ['csa', 'hca'] },
  { id: 'layers', label: 'Share across layers', chinese: '层与层之间共享', members: ['csa2'] },
  { id: 'state', label: 'A fixed-size state instead of a cache', chinese: '用固定大小的状态代替缓存', members: ['gdn', 'kda'] },
]

/** What the fidelity badge of a panel means, in one line. */
export const FIDELITY_COPY: Record<'numeric' | 'teaching' | 'structure', { label: string; chinese: string }> = {
  numeric: { label: 'Reproducible math', chinese: '数值可复算：算法和论文一致，只是把维度缩小到 4，方便手算核对。' },
  teaching: { label: 'Scaled teaching math', chinese: '教学缩放：核心算法一致，窗口、压缩比、Top-K 这些规模用了很小的教学值。' },
  structure: { label: 'Structure only', chinese: '只画结构：表示谁读谁、谁复用谁，不计算任何数值。' },
}
