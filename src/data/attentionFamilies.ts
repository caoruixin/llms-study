// Copy for chapter 3 of the Guided lesson ("How attention evolved"): the six families of src/lib/attention/families.ts.
// English labels, Chinese explanations. Loaded with the chapter's lazy chunk; step headings are in attentionLesson.ts.
//
// Every statement about a mechanism rephrases — for a learner who has just finished chapters 1 and 2 — what is
// already in src/data/attentionTheory.ts, the Lab captions (attentionCaptions.ts), the catalog terms
// (architectureTerms.ts) and the evolution storyline; it adds no behaviour. Numbers introduced with 「实验室里」 are
// the Lab's teaching fixture (window 3, Top-2, α = 0.8 …), the same values the Lab's trace computes with.
//
// Rules checked by src/lib/attention/lessonChapters.test.ts:
//   · a family's copy names only its own mechanisms, the chapter-1 baseline MHA, and — for the sparse family — the
//     mechanism each member's cache is built on (families.ts `FAMILY_BASES`: MLA for DSA, GQA for QSA / MSA);
//   · every mechanism of a family has its own line, and nothing else has one;
//   · no ranking or priority words (首创 / 第一个 / 最早 / 率先 / first / earliest);
//   · explanations are 2–4 sentences and use known concepts.
import type { FamilyId } from '../lib/attention/families'
import type { MechanismId } from './architectureTypes'
import type { ConceptId } from './architectureTerms'
import type { LessonText } from './attentionLesson'
import type { LessonStepBody } from './attentionLesson2'

const c = (concept: ConceptId, text: string) => ({ concept, text })

export interface FamilyCopy extends LessonStepBody {
  /** What this family changes in the chapter-1 picture, for the family map: English label + Chinese gloss. */
  change: string
  changeChinese: string
  /** Same / Changes / Saves / Costs, one short line each. */
  same: string
  changes: string
  saves: string
  costs: string
  /** One line per mechanism of the family. */
  mechanisms: Partial<Record<MechanismId, string>>
  /** Where the family touches `softmax(QKᵀ/√d + mask) · V`. */
  formulaNote: string
  /** What the numbers under the picture are — or why there are none. */
  numbersNote: string
}

export const FAMILY_COPY: Record<FamilyId, FamilyCopy> = {
  share: {
    change: 'Fewer cache rows',
    changeChinese: '缓存的行变少',
    explanation: [
      '第 1 章里每个 head 都有自己的 W_K 和 W_V，所以缓存里每个 head 一行。',
      '这一族的想法是：Q 还是每个 head 各算各的，K 和 V 让几个 head 合用一份。',
      '读的是同一份 K/V，但 Q 不同，所以每个 head 的权重和输出仍然不一样。',
    ],
    tryIt: '把 K/V 的份数从 4 调到 2、再到 1，看缓存少了几行、四行权重还一不一样。',
    shapes: ['K/V sets per token: 4 → 2 → 1', 'weights: still 4 rows'],
    realSize: '目录里的 Llama 3 70B 条目：64 个 Query head 配 8 个 KV head。',
    recap: '共用 K/V：缓存的行数从 head 数降到组数，每个 head 的 Q 和权重仍然各算各的。',
    same: '每个 head 仍然有自己的 Q，各自打分、各自 softmax、各自输出；公式一个字都没变。',
    changes: 'K 和 V 不再每个 head 一份：同一组的 head 读同一份 K/V。',
    saves: '每个 token 要存的 K/V 份数，从「head 数」降到「组数」。',
    costs: '同组的 head 只能从同一份 K 和 V 里找：在注意力这一步，它们的区别只剩各自的 Q。质量受不受影响，要看具体训练。',
    mechanisms: {
      mha: 'Baseline · 每个 head 一份 K/V，也就是第 1 章的做法。',
      mqa: '所有 head 共用 1 份 K/V。',
      gqa: 'head 分成几组，每组共用 1 份 K/V（实验室里是 2 组：H0·H1 和 H2·H3）。',
    },
    formulaNote: '公式没有变。变的是 K 和 V 有几份：几个 head 的 Q 对上的是同一份 K。',
    numbersNote: '下面的权重是在这句话上重新算的：同组的 head 直接借用组里编号最小的那个 head 的 W_K 和 W_V。真实模型里，共用的 K/V 是带着「共用」一起训练出来的，所以这些数字只说明「共用之后各个 head 仍然不同」，不代表真实模型的权重。',
  },
  latent: {
    change: 'Smaller cells',
    changeChinese: '每一格变小',
    explanation: [
      '共用 K/V 之后，每个 token 存的仍然是完整长度的 K 和 V。',
      '这一族换一个方向：每个 token 只存一个短得多的 ', c('latent', 'latent'), ' 向量，再加一小段带位置信息的 key，所有 head 共用这一条。',
      '用的时候也不把它还原成完整的 K/V：打分前把升维矩阵并进 Q，取内容时先对 latent 加权求和，再升维一次。',
    ],
    tryIt: '按顺序点「存 / 打分 / 取内容」，看 latent 在这三步里分别怎么用。',
    shapes: ['cache: 1 row, c + kᴿ per token', 'weights: still 4 rows'],
    realSize: '目录里的 DeepSeek-V3 条目：每个 token 每层缓存 512 + 64 = 576 个数。',
    recap: '存 latent：每个 token 只存一个短向量，缓存仍然是每个 token 一条。',
    same: '每个 head 仍然有自己的 Q；仍然是每个 token 一条缓存，对看得见的 token 逐个打分、softmax、加权求和。',
    changes: '缓存里不再是完整的 K 和 V，而是一个低维的 latent 向量 c，外加一小段位置 key；所有 head 共用这一条。',
    saves: '每个 token 存的数变少：只和 latent 的长度有关，不再乘 head 数。',
    costs: '仍然是每个 token 存一条，缓存照样随上下文变长；每一步也仍然要把全部历史读一遍。',
    mechanisms: {
      mla: '缓存一个共享的 latent 向量 c 和一小段位置 key（实验室里各 2 个数）。',
    },
    formulaNote: 'K 和 V 不再直接存在缓存里：它们都由同一个 latent 向量 c 乘上各自的矩阵得到，缓存里只留 c 和位置 key。',
    numbersNote: '这一族只画结构和存储的账，不在这句话上重算数字：latent 的投影需要另一组教学数值。实验室里有完整的、可以复算的版本。',
  },
  window: {
    change: 'Fewer columns kept',
    changeChinese: '只留最近几列',
    explanation: [
      '还有一个更直接的办法：太旧的 token 干脆不留。',
      '缓存只保留最近 W 个 token 的 K/V，也就是一个', c('sliding-window', '滑动窗口'), '；更早的那一列被删掉，打分和 softmax 只在窗口里做。',
      '缓存从此不再随上下文变长，代价是窗口之外的词这一层再也读不到。',
    ],
    tryIt: '拖动窗口大小 W，看「它」还读不读得到「小猫」。',
    shapes: ['cache: at most W columns', 'weights: at most W numbers, sum = 1'],
    realSize: '实验室里的窗口是 3 个 token。用窗口的层只管近处，更远的信息要由别的层或其他记忆路径承接。',
    recap: '只留窗口：缓存不再变长，窗口之外的词这一层读不到。',
    same: 'Q、K、V 的算法，以及打分、softmax、加权求和都不变；窗口里的 token 和以前一样被读。',
    changes: '缓存只保留最近 W 个 token 的 K/V，更早的被删掉。相当于 mask 除了挡住「还没出现的」，还挡住了「太旧的」。',
    saves: '缓存不再随上下文变长，最多 W 列；每一步也最多读 W 个 token。',
    costs: '窗口之外的信息这一层读不到，要靠别的层或其他记忆路径承接。',
    mechanisms: {
      swa: '滑动窗口：只保留并读取最近 W 个 token（实验室里 W = 3）。',
    },
    formulaNote: '相当于 mask 多挡了一段：除了还没出现的 token，太旧的 token 的分数也变成 −∞。',
    numbersNote: '下面两行权重都是在这句话上算的：把窗口之外 token 的分数改成 −∞，再对剩下的做 softmax。分数用的是第 1 章 H0 的分数。',
  },
  sparse: {
    change: 'Fewer cells read',
    changeChinese: '每一步少读几格',
    explanation: [
      '前面几族省的都是「存多少」。这一族省的是「每一步读多少」：上下文很长时，每生成一个 token 都要把全部历史读一遍。',
      '做法是先挑再读：一个很小的索引器先给历史打分，取 ', c('top-k', 'Top-k'), '，主 Attention 只读被挑中的。',
      '缓存一点没少：没被挑中的 token 还在缓存里，只是这一步不读。',
    ],
    tryIt: '拖动 k，看只读分数最高的 k 个 token 时，权重是怎么重新分配的。',
    shapes: ['cache: every token kept, plus Indexer K', 'read per step: k entries'],
    realSize: '目录里的 DeepSeek-V3.2-Exp 条目：每次读 top-2048 个 token。',
    recap: '只读选中的：缓存照存，每一步只读索引器挑出的 Top-k——省计算，不省存储。',
    same: '主缓存照旧是每个 token 存一条；在被选中的 token 上，打分、softmax、加权求和和原来一样。',
    changes: '多了一个索引器：它用自己的一套很小的 Q 和 K 先给历史打分，挑出 Top-k；主 Attention 只读被挑中的，softmax 也只在这些位置上归一化。',
    saves: '主 Attention 每一步要读的 token 数，从全部历史降到选中的几个（或几块）。省的是计算；索引器仍要给全部历史打分，只是它很小。',
    costs: '和它自己的底座比（DSA 的底座是 MLA，QSA / MSA 的底座是 GQA），存储没有省，反而多了一份 Indexer K。没被选中的 token 这一步读不到。',
    mechanisms: {
      dsa: '逐 token 挑 Top-k，所有主 head 共用一份名单；主缓存和 MLA 一样，存的是 latent（实验室里是 Top-2）。',
      qsa: '按小块来挑：选中一块就读块里的全部 token，还没凑满一块的尾部直接保留；主缓存和 GQA 一样，是分组共用的 K/V（实验室里 4 个 token 一块，选 1 块）。',
      msa: '每个 KV 组各挑各的块，块的分数取块内 token 的最高分，当前所在的 Local Block 一定保留；主缓存和 GQA 一样（实验室里 2 个 token 一块）。',
    },
    formulaNote: '相当于 mask 再多挡一批：没被索引器选中的 token，这一步的分数也当作 −∞。',
    numbersNote: '下面的数字是在这句话上算的。挑选规则是这个小例子自己的：直接取 H0 分数最高的 k 个 token。真实的索引器是另一个单独的小网络，有自己的 Q 和 K，比主 Attention 便宜得多，选出的名单由多个 head 共用。',
  },
  summaries: {
    change: 'Columns merged, rows shared',
    changeChinese: '几列并成一条，多层共用',
    explanation: [
      '稀疏读取之后，历史仍然是每个 token 存一条。',
      '这一族把历史一块块压成摘要：每凑满一块 token，就加权压缩成一条，Q 读的是摘要；最近的几个 token 另外原样留在一个局部窗口里。',
      '再往前一步是跨层共享：一份全局的 KV 由多层共用，不必每层各存一份。',
    ],
    tryIt: '切换这一族的三种机制，再挪动当前 token，看 token 怎么一块一块并成摘要。',
    shapes: ['cache: 1 summary per block + a local window', 'cross-layer: one Global KV for several layers'],
    realSize: '实验室里 CSA 是 2 个 token 一条摘要，HCA 是 4 个，局部窗口都是 3 个 token；这些都是教学用的小数字。',
    recap: '压成摘要并共享：缓存从每个 token 一条变成每块一条，还可以多层共用一份。',
    same: '仍然是 Q 对缓存里的条目打分、softmax、加权求和；最近的几个 token 仍然原样保留在一个局部窗口里。',
    changes: '历史不再逐 token 长期保存：每凑满一块 token，就加权压缩成一条摘要，Q 读的是摘要，局部窗口另留最近几个。还可以让多层共用同一份缓存。',
    saves: '缓存的条目数：从「每个 token 一条」降到「每块一条」；跨层共享还省掉了层与层之间的重复。',
    costs: '摘要仍然随上下文变多，只是慢得多；块内的细节被压掉了，最近的部分靠局部窗口补回来。',
    mechanisms: {
      csa: '每条摘要由当前这一块和前一块一起压成（有重叠），再用索引器在更早的摘要里挑着读（实验室里 2 个 token 一条，选 1 条）。',
      hca: '压缩比更高，块与块不重叠；不做挑选，当前 token 所在那一块之前的摘要全部读（实验室里 4 个 token 一条）。',
      csa2: '层与层分工：一份 Global KV 由多层共用，有的层重新索引，有的层直接沿用上一次选出的 Top-K。实验室里只画结构，不算数值。',
    },
    formulaNote: '公式的形状不变，只是 K 和 V 的每一条不再对应一个 token，而是对应一块 token 的摘要。',
    numbersNote: '这一族只画结构和存储的账，不在这句话上重算数字：压缩用的权重需要另一组教学数值。实验室里有 CSA 和 HCA 的完整计算；CSA2 在实验室里也只画结构。',
  },
  state: {
    change: 'No grid at all',
    changeChinese: '整张表换成固定大小的状态',
    explanation: [
      '只要还在一条条存 K/V，缓存就会随上下文变长。',
      '这一族换了一种记法：不存逐 token 的缓存，每个 head 只留一个固定大小的', c('state-matrix', '状态矩阵'), ' S；每来一个 token，先让 S 衰减一点，再把「还没记住的部分」写进去，输出直接由 S 和 q 算出。',
      '所以这里没有对历史 token 的 softmax，也没有一行权重。',
    ],
    tryIt: '挪动当前 token，对比缓存和状态各占多少个数；再切换这一族的两种机制，看衰减方式有什么不同。',
    shapes: ['state: 1 matrix per head (d × d)', 'no per-token cache, no weights row'],
    realSize: '目录里用这类层的模型都是混合栈，例如 Qwen3.5 每 3 层 GDN 配 1 层注意力。',
    recap: '换成状态：每个 head 一个固定大小的矩阵，不随上下文变长，也不能逐条回看历史。',
    same: '每个 head 仍然从当前 token 算出 q、k、v；各个 head 的输出仍然 Concat 之后乘 Wᴼ。',
    changes: '没有逐 token 的缓存，也没有对历史 token 的 softmax。每个 head 只有一个状态矩阵 S：先衰减，再把「还没记住的部分」写进去，输出是 S·q。',
    saves: '状态的大小不随上下文变长，每一步的计算量也不随上下文变长。',
    costs: '全部历史被压进一个固定大小的矩阵，无法逐条精确回看；目录里用它的模型都是混合栈，留少数注意力层去精确回看。',
    mechanisms: {
      gdn: '整个状态用同一个数 α 等比例衰减（实验室里 α = 0.8）。',
      kda: '每个 key 通道有自己的 α：有的通道忘得快，有的几乎不忘。',
    },
    formulaNote: '这一族不用上面这条公式：没有 softmax，也没有逐 token 的 K 和 V。它用的是下面这组更新式。',
    numbersNote: '这一族只画结构和存储的账，不在这句话上重算数字：状态的更新需要另一组教学数值。实验室里有 GDN 和 KDA 的完整计算。',
  },
}

export interface EvolutionStepCopy {
  explanation: LessonText
  tryIt: string
  shapes: readonly string[]
  realSize: string
}

export const OVERVIEW_COPY: EvolutionStepCopy = {
  explanation: [
    '第 1 章的结果可以画成一张图：缓存里每个 head 一行、每个 token 一列，每一格存着那个 token 的 K 和 V；提问的词拿 Q 去读整行，得到一行权重。',
    '第 2 章算过这张表有多大：每来一个 token 多一列，还要乘层数和并发数。',
    '实验室里的 13 种机制都是在改这张图。按它们解决的问题可以分成六族，每一族主要改一处。',
  ],
  tryIt: '换一种排序看下面的表；再点一族，看它改了这张图的哪里。',
  shapes: ['cache: 4 rows × 6 columns of K/V', 'weights: 4 rows × 6'],
  realSize: '表里的数字来自实验室的教学配置（8 个 token、4 个 head、每个 4 维），只用来比较机制之间的差别，不是任何真实模型的数字。',
}

export const RECAP_COPY: EvolutionStepCopy = {
  explanation: [
    '六族机制改的是同一张图的不同地方：有的少存几份，有的每份存小一点，有的少留几列、少读几格，有的换了一种记法。',
    '它们是不同方向的优化，可以组合在同一个模型里。',
    '接下来可以去实验室，看每一种机制完整的计算过程。',
  ],
  tryIt: '选一个出口：去实验室看完整轨迹，或者去「模型演进」看哪些模型用了什么。',
  shapes: ['6 families · 13 mechanisms'],
  realSize: '一个真实模型里，不同的层可以用不同的机制；「模型演进」的档案里写着每个模型用了哪些。',
}

export const FAMILY_LABELS = {
  before: 'Before · chapter 1',
  beforeChinese: '第 1 章的做法',
  after: 'After',
  same: 'Same',
  sameChinese: '一样的',
  changes: 'Changes',
  changesChinese: '变了的',
  saves: 'Saves',
  savesChinese: '省了什么',
  costs: 'Costs',
  costsChinese: '代价是什么',
  mechanisms: 'In this family',
  mechanismsChinese: '这一族的机制',
  openLab: 'Open in the Lab',
  openLabChinese: '在实验室里看',
  usedBy: 'Where models use it',
  usedByChinese: '哪些模型在用',
  usedByNone: '目录里的模型没有把它列为 Attention 机制。',
  classified: 'classified',
  classifiedNote: '本目录的分类，不是厂商对这个模型的叫法',
  stats: 'Storage and reads at a glance',
  statsChinese: '存多少、读多少',
  statsNote: 'Lab teaching fixture · 实验室教学配置的数字（4 个 head、每个 4 维；K/V 与索引按 FP16，状态按 FP32），取自实验室句子的最后一个 token（t8，共 8 个）。不是任何真实模型的数字。',
  statsLayerNote: '除 CSA2 外都只算一层；CSA2 讲的是四层之间的共享，所以算的是四层合计。',
  statsToggle: 'All 13 mechanisms',
  statsToggleChinese: '13 种机制的完整对比表',
  baseOf: 'base of',
  baseNote: '稀疏读取本身不省存储：主缓存仍然保留每个 token，还要多存一份 Indexer K。表里这几行比 MHA 小，是因为它们的底座缓存本来就小：',
  baseNoteIndex: 'Indexer K',
  formulaNoteAll: '同一张图，六族各改一处（F 族换了一种记法，不用这条公式）',
  back: 'Back to',
  backToTab: 'Model evolution · 返回模型演进',
  structureOnly: 'Structure only · 只画结构',
  recomputed: 'Recomputed on the lesson sentence · 在这句话上重新算的',
  map: 'What each family changes in this picture',
  mapChinese: '每一族改了这张图的哪里',
  recapLab: 'Start in the Lab: MHA next to GQA',
  recapLabChinese: '先在实验室里把 MHA 和 GQA 并排看',
  recapStoryline: 'Follow the storyline in Model evolution',
  recapStorylineChinese: '去「模型演进」沿故事线看模型',
  recapChapter1: 'Back to chapter 1',
  recapChapter1Chinese: '回到第 1 章',
} as const

/** The three stages of the latent family's "follow the read path" interaction. */
export const LATENT_PATH: readonly { id: 'store' | 'score' | 'aggregate'; label: string; chinese: string; line: string }[] = [
  { id: 'store', label: 'Store', chinese: '存', line: '当前 token 被压成一个短的 latent 向量 c，外加一小段位置 key，写进缓存。缓存只有 1 行，所有 head 共用；完整的 K、V 没有被存下来。' },
  { id: 'score', label: 'Score', chinese: '打分', line: '不把 c 还原成完整的 K：把每个 head 的升维矩阵提前并进 Q，直接和 c 做点积，再加上位置部分的分数，然后照常缩放、加 mask、softmax。每个 head 得到自己的一行权重。' },
  { id: 'aggregate', label: 'Aggregate', chinese: '取内容', line: '每个 head 先按权重对缓存里的 c 加权求和（仍然是短向量），再乘自己的升维矩阵一次，得到这个 head 的输出。先求和再升维，就不用为每个历史 token 还原一份 V。' },
]
