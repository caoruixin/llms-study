# 扩展指南（EXTENDING）

本应用的扩展性来自一个核心设计：**所有内容都是 `src/data/` 下的类型化数据，组件只负责渲染**。
新增一个模型/硬件/引擎/题目，绝大多数情况只是往数组里加一个对象，不用碰任何组件代码。

## Agent RL 扩展约定

- 内容、阶段、算法解释、六个配方、数据样例与来源集中在 `src/data/agentRl.ts`。厂商易变事实保留来源和核验日期，不把教学单价写成官方报价。
- `src/lib/agentRl/` 的环境、采样、奖励、优势、更新、评测与计费都是纯函数。`types.ts` 是共享契约；UI 从同一 `Trajectory` 和账本取数，不自行生成学习曲线。
- 环境真值只供工具与独立验收访问。Policy 只能读观察；新场景必须支持重置、终止和工单家族分区。默认 80/40/40 个训练/验证/测试工单，生产另用新 ID。
- 初始策略的弱工具偏好明确展示；REINFORCE 使用历史基线，PPO 更新 Critic，GRPO 按同任务组归一化且精确计算小动作空间 KL。新增算法须提供可手算/数值梯度测试，并声明相对真实 LLM 的简化。
- 模拟 UI 状态在 `src/components/agent-rl/rlStore.ts`；只持久化版本化配置、学习进度和视图。轨迹、权重、评测、价格及对照结果只在内存。改配置重开实验；暂停/离开页面停止自动推进。
- 新计费项必须说明实际事件数、Token 估算假设和归属方；同一工作不能同时收 Token 与 GPU 时间。训练处理量与带损失输出量分开，零成功不做除法。
- 验证：`npx vitest run src/lib/agentRl src/components/agent-rl/rlStore.test.ts`；`node scripts/agent-rl-repro.mjs`（可用 `--engine=chromium` 或 `--base=http://localhost:5173`）。后者经 UI 检查训练、评测、发布、回滚和手机布局，截图放 `output/playwright/agent-rl/`。

## 扩展点速查表

| 想扩展什么 | 改哪个文件 | 类型约束 | 要碰组件吗 |
|---|---|---|---|
| 新增模型演进目录条目（`/architecture?tab=evolution`） | `src/data/architectureModels.ts` + `architectureRevisions.ts`（厂商/家族在 `architectureVendors.ts`） | `ArchitectureModel`（经 `fresh({...})`；八维度 + 官方来源 + 固定 revision） | 否 |
| 新增显存/推理计算器模型（`/inference`） | `src/data/models.ts` | `ModelSpec` | 否（计算器自动出现；进目录还需在 `architectureModels.ts` 的 `LEGACY` 登记） |
| 新增架构术语 / 注意力变体 | `src/data/architectureTypes.ts` 的 `TermId` + `architectureTerms.ts`；速查表在 `src/data/attention.ts` | union 字面量 + `ArchitectureTerm`（**不要**扩 `MechanismId`：它与 Attention 实验室内核耦合） | 否 |
| 新增一种实验室机制（第 14 个 `MechanismId`） | 见下文「演练 ①-b」：引擎、理论记录、说明文字、2D 布局、课程的族 | `MechanismId` + 一串由测试强制的登记点 | 多半要（课程里那一族的图） |
| 新增课程的基础概念（Concept 弹层） | `src/data/architectureTerms.ts` 的 `ConceptId` + `CONCEPTS`（同步 `architectureTerms.test.ts` 的清单） | 一两句中文、≤120 字、以句号结尾；不进 `TERMS` | 否 |
| 改导览文案（第 1–3 章） | `src/data/attentionLesson.ts`（第 1 章、各章标题与每步标题）、`attentionLesson2.ts`（第 2 章）、`attentionFamilies.ts`（第 3 章） | `lessonSteps.test.ts` / `lessonChapters.test.ts` 的文案约束 | 否 |
| 新增 GPU / 机架 | `src/data/hardware.ts` | `GpuChip` / `RackSystem`（分层实体，禁跨层对比） | 否 |
| 新增推理引擎/算子/组件 | `src/data/stack.ts` 对应层的 `components` | `StackComponent`（what + interview 两段） | 否 |
| 新增推理架构图/组件 | `src/data/archAtlas.ts` | `ArchDiagram` / `ArchComponentDef`（组件全局注册一次，图内只声明放置；含数字的 benefit 必带 `sourceIdx`） | 否 |
| 新增推理 KPI / 诊断规则 | `src/data/inferenceKpis.ts` + `src/lib/kpiEngine.ts` | `KpiDefinition` / 纯函数；必须区分 target / estimated / measured | 否 |
| 新增生命周期阶段 | `src/components/LifecycleSim.tsx` 的 `STAGES` | — | 是（该数组就在组件内） |
| 新增模拟公式 | `src/lib/simEngine.ts` + `simEngine.test.ts` | 纯函数 + 必配已知算例单测 | 否 |
| 新增 KDA 推导步骤 / 演示场景 | `src/data/kda.ts` 的 `KDA_DERIV_STEPS`（场景数值改 `src/lib/kdaEngine.ts` 的 `DEFAULT_SCENARIO`） | `DerivStep`（`body` 必须是 `(step, fmt) => string` 取数函数，**禁写死数字**）+ `ScenarioSpec` | 否（四个 tab 组件全部按 `views` 声明渲染） |
| 新增面试题 | `src/data/questions.ts` | `Question`（mustCover/redFlags 必填） | 否 |
| 新增 ROI/POC 案例 | `src/data/cases.ts` | `WorkedCase` | 否 |
| 新增 API 价格行 | `src/data/pricing.ts` | `PriceRow`（sourceUrl+asOf 必填） | 否 |
| 新增评分 Provider | `src/store.ts` 的 `PROVIDERS` + `vite.config.ts` 的 `routes` + `.env.example` | `ProviderPreset` + 代理 allowlist | 否 |

> 架构图谱的 `variantNote` 琥珀语义：它是对比模式里**唯一**参与「调整（琥珀）」判定的字段——
> 两图同一组件的 `norm(variantNote)`（trim、缺省归空串）不相等即亮琥珀。因此只在组件**职责/形态有实质差异**时写（≤40 字），
> 数量/规格差异写 `badge`（不参与 diff），图内风味补充写 `detail`（不参与 diff）。措辞漂移会造成琥珀误报，不确定就不写。

> AIPerf 导入的口径约束：`unit` 以 artifact 内容为准；系统输出 TPS、单用户 tok/s、RPS 与 Goodput 是四个不同指标。
> Goodput 只接受 AIPerf 已按逐请求 SLO 计算的值，禁止用多个 p95 汇总值二次伪造。分析层只转换明确识别的时间/速率/比例单位，
> 未知单位与官方 collated 中未携带 unit 的统计都显示 N/A；缺 unit 的 Server/Telemetry series 仅保留原始审计值，不能进入诊断。
> 多维 Sweep 不会被静默混成单轴曲线，不同 `sweep_id`（或无 ID 时不同来源文件）也必须分组选择，绝不跨实验连线。
> 实测 Goodput 进入 Sizing 前还必须显式填写客户体验 SLO 与最低逐请求达标率，并核对模型、量化、ISL/OSL、引擎版本、
> 负载、GPU 拓扑、原始 SLO 与容量单元完全一致；两类 SLO 都没有通用默认值。

> `/inference` 成本状态口径：`systemTps` 是“每容量单元的系统输出 TPS”，`hourlyCost` 是当前 `gpuCount` 对应的整集群时成本。
> 场景的模型/GPU/量化/batch/ISL/OSL/容量单元变化会使旧 TPS 指纹失效；API 与自建比较统一使用“每百万输出 token”。

> 价目表刷新（`src/data/pricing.ts`，最近一次 2026-12-08）：每个数字只取厂商自己的定价页／模型页，当天抓取；新闻、聚合站只能当线索。
> 读不到官方页的行保留原值和原 `asOf`，不猜、不换算币种、不沿用上一代的数字。逐行核对后更新 `PRICING_VERIFIED_ON`，
> 用 `// YYYY-MM-DD 替换：…` 注释记下换代，重算 `PRICING_NOTES` 里的每个数字和倍数，并一起改引用这些行的 `cases.ts`、`agent.ts` 及其测试。
> 读页面的办法：OpenAI（页面 URL 后加 `.md` 可拿到含长上下文档的全表）、DeepSeek、Anthropic 用普通 HTTP 即可；
> Google（已跳到 `aistudio.google.com/docs/pricing`）、智谱两站、QwenCloud、Kimi、MiniMax、Mistral 是 JS 渲染，
> 用本机 Chrome `--headless --virtual-time-budget=15000 --dump-dom <url>` 后去标签再读；页签里的档位（如 Gemini 的 Batch）要用 Playwright 点开才进 DOM。

## 演练 ①：新增一个模型（例：Qwen4-35B-A3B 发布了）

模型有两个互相独立的入口，先确定要加到哪一个：

**A. 模型演进目录**（`/architecture?tab=evolution`，绝大多数情况）。完整规则见
[`docs/architecture-lab.md` 的「证据维护」](docs/architecture-lab.md#证据维护)，要点：

1. **先核验，再写条目。** 运行只读脚本拿到官方仓库的 commit SHA、licence tag、gated 状态与提交历史，
   然后在该 SHA 上阅读 README / config.json / LICENSE：

   ```bash
   node scripts/architecture-revisions.mjs --commits Qwen/Qwen4-35B-A3B
   # 阅读 https://huggingface.co/Qwen/Qwen4-35B-A3B/raw/<sha>/README.md 与 config.json
   ```

2. **准入门槛**：官方组织仓库含权重并记录 40 位 SHA；许可证读自仓库；发布日期来自官方公告或首次权重提交
   （只确定月份就写 `YYYY-MM`）；八个维度至少三个有官方来源。不足三个维度 → 写进 `UNPROFILED_RELEASES`
   （列表下方一行脚注）；读不到文件（gated）→ 不收录。二手报道的数字只是线索，不能抄进来。
3. 在 `src/data/architectureRevisions.ts` 追加仓库的 `revision` / `verifiedOn` / `weightFiles`。
4. 在 `src/data/architectureModels.ts` 里**当次核验批次**的 `makeAuthoring('<核验日期>')` 块内追加一个 `fresh({...})`：

   ```ts
   fresh({ id: 'qwen4-35b-a3b', family: 'Qwen', name: 'Qwen4-35B-A3B', released: '2026-12', weightsUrl: hf('Qwen/Qwen4-35B-A3B'),
     license: 'Apache 2.0', predecessorId: 'qwen38-flash-next',          // 同 family，且来源支持才填
     parameters: { backboneB: 35, activeB: 3, lookupB: 20, predictionHeadB: 2, note: '…官方口径…' },  // 来源没写的填 null / 省略
     context: '1,048,576 native', mechanisms: ['gdn', 'qsa'],             // 只能用已有的 13 个 MechanismId
     summary: '…', changes: [/* 已披露的维度；缺的自动显示 Not disclosed */], evidence: [/* ≤3 条，带评测条件 */],
     sources: [source(hf('Qwen/Qwen4-35B-A3B')), source(hf('Qwen/Qwen4-35B-A3B/blob/main/config.json'), 'Official configuration', '…', 'config')],
     topology: topology([/* 4–5 个节点 */]) }),
   ```

   - **不写 `vendor`**：厂商由 `family` 经 `architectureVendors.ts` 的 `FAMILIES` → `VENDORS` 派生，Provider 筛选因此每个厂商只有一项。
     新 family / 新官方 HF 组织先在该文件登记。
   - `source()` / `fresh()` 自动带上该批次的核验日期，仓库内链接自动固定到已记录的 revision。**不要**改动未重读条目的日期或 revision。
   - 维度用 `decoder() input() rope() rms() attention([...]) moe(...) mtp()` 等辅助函数；来源不是模型卡时用 `cite(change(...), 'config', 'paper')` 标注。
   - 新的 Attention 变体不在 13 个 `MechanismId` 内：只加 `TermId`（`architectureTypes.ts` + `architectureTerms.ts`），不扩 `MechanismId`。
   - 机制名称以厂商对该模型的原话为准。目录术语若是我们依据 config / 头数 / 与前代一致性做的归类，用 `classify(change(...), 'term')` 标出，
     并在说明里写一句「…是本目录的分类」和依据；依赖前代时把前代的模型卡与 config 也列入 `sources`（id 为 `predecessor` / `predecessor-config`）。
5. **补上给学习者看的那一层**（都在 `src/data/architectureStories.ts`，不写进条目本身；细则见
   [`docs/architecture-lab.md` 的「演进页的叙事数据」](docs/architecture-lab.md#演进页的叙事数据)）：
   - `MODEL_STORIES[id]`：`what`（改了什么）/ `why`（为什么重要）各 1–2 句大白话中文，可选一行 `caveat`。
     **只说这个条目自己说过的话、只用条目里已有的数字**；不写价格、不写行业史式的概括、不写任何排名或先后（首创 / 最早 / 率先）。
     提到别的模型只能写成目录关系（「目录里 X 以它为对照基线」），且对方须是上一代、直接下一代或同厂商条目；测试里有一张引用清单要同步更新。
   - `MODEL_MAP_META[id]`：`mapLabel`（演进图上的短名）；有 `predecessorId` 时按条目原话填 `predecessorKind`
     （`successor` 实线；`variant` / `new-base` / `refresh` 虚线；缺省为 `successor`）。
   - 跑一次 `npx vitest run src/lib/evolution/axisDiff.test.ts`：新模型相对上一代（没有上一代就相对经典 Transformer）
     的八维差异是按**术语集合**算出来的。对照两个条目的原文逐项看一遍，算得不对的维度在 `AXIS_DELTAS[id]`
     里写一条带 `note` 的覆盖，然后把这一行补进测试里的 `PREDECESSOR_EDGES` / `CLASSIC_ROWS`。
   - 如果它是某个故事节拍的代表模型，把 id 加进 `src/data/evolutionStoryline.ts` 对应 beat 的 `exemplarIds`。
6. 更新 `CATALOG_VERSION` / `CATALOG_VERIFIED_ON`，刷新 `src/data/attention.ts` 的「代表模型」列，
   跑 `npx vitest run src/data src/lib/evolution src/lib/architectureUrl.test.ts`
   （来源、revision、前代、厂商、日期、故事覆盖与数字、差异表、布局不重叠都有断言），
   再跑浏览器回归 `node scripts/evolution-repro.mjs`（先 `npm run dev`）。

> 新模型用到的机制已经在 13 个 `MechanismId` 之内时，不需要为课程做任何事：它列进 `mechanisms` 之后，
> 导览第 3 章那一族的「哪些模型在用」（`modelsUsing`，最多 3 个，厂商原话在前、`classified` 在后、新的在前）
> 和演进页的 “Explain · 讲解 →” 标签都会自动带上它。`familyModels.test.ts` 钉了几条当前结果（例如 CSA2 的两个模型、
> 目录里没有模型列出 MHA / MQA），目录变了要同步更新。

**B. `/inference` 显存与成本计算器**（需要可计算的 KV 维度时才加）。`src/data/models.ts` 追加一个 `ModelSpec`：

```ts
{
  id: 'qwen4-35b',
  name: 'Qwen4-35B-A3B',
  vendor: '阿里 Qwen',             // 仅计算器页面使用；目录的厂商名不读这里
  year: 2026,
  totalParamsB: 35,
  activeParamsB: 3,
  moe: { experts: 256, activePerToken: 8 },
  attentionType: 'GDN',            // 已有类型直接用
  kvSpec: { kind: 'unsupported', note: 'GDN 状态 + QSA 稀疏 KV，旧公式不适用' },  // ← 关键：三选一
  contextK: 1000,
  license: 'Apache 2.0',
  multimodal: true,
  sourceUrl: 'https://...',        // 溯源必填
  asOf: '2026-12',
  diffVsTransformer: ['...'],
  highlights: [{ title: '...', what: '一句话机制', why: '为什么重要' }],
}
```

- `kvSpec.kind` 是**判别式联合**：`mha-gqa` / `mla` 给维度就能算显存；查不到维度就用
  `unsupported`——计算器会显示「该架构不支持数值估算」而不是编造数字。**宁可不算，不给伪精确**。
- `models.ts` 的模型**不会自动**进入目录：还要在 `architectureModels.ts` 的 `LEGACY` 记录里登记
  `{ family, repo, predecessorId?, changes }`。漏登记时该模型被排除在目录之外，并且
  `architectureModels.test.ts` 失败（`LEGACY_UNMAPPED` 非空），不会再出现 `huggingface.co/undefined` 链接。
- 如果它带来了计算器需要区分的全新注意力类型：在 `types.ts` 的 `AttentionType` 加一个字面量，
  TypeScript 会在所有 switch 分支处报错提示你补全。

## 演练 ①-b：给 Attention 实验室和导览新增一种机制

平时**不要**做这件事：目录里的新变体只加 `TermId`（见上）。只有当它值得一条可以逐步播放、逐数核对的轨迹时才扩
`MechanismId`。扩的时候，下面每一处都有测试卡着，漏一处就会失败。细则在
[`docs/architecture-lab.md`](docs/architecture-lab.md) 与 [`docs/attention-theory-audit.md`](docs/attention-theory-audit.md)。

1. **类型与术语**：`architectureTypes.ts` 的 `MechanismId`（它也是 `TermId`）；`architectureTerms.ts` 的 `TERMS`、`TERM_PLAIN`、
   `MECHANISMS`；`src/data/attention.ts` 的速查表一行。
2. **引擎**（`src/lib/attention/engine.ts`）：轨迹怎么算（`buildAttentionTrace` 里的分支）、存什么（`storageRegions` /
   `memoryLedger`）、几份 K/V（`kvHeadCount`）。配 `engine.test.ts` 的独立算例与 `sceneGraph.test.ts` 的语义断言。
   固定系数是公开的教学数值，不是 checkpoint 权重。
3. **理论记录**：`src/data/attentionTheory.ts` 一条（官方来源、定位、已实现、省略项、公式），并在
   `docs/attention-theory-audit.md` 的逐机制表里加一行。之后任何界面文字都只能改写这条记录，不能新增行为。
4. **说明文字**（`src/data/attentionCaptions.ts`）：`CAPTION_FAMILY` 归入一个家族，`OVERRIDES` 写它不同的阶段，
   `EMPTY_STAGES` 列出对它为空的阶段，需要点名的基础机制写进 `CAPTION_BASES`，`MECHANISM_GROUPS` 决定工具栏位置；
   `src/lib/attention/formulaFocus.ts` 的 `FORMULA_FOCUS` 给公式每个子句标阶段。
5. **2D 布局**（`src/lib/attention/layout2d.ts`）：选三种变体之一（attention：token 列网格；recurrent：每个 Head 一列的状态；
   structural：层 × 角色）。`sceneGraph.ts` 给节点的 `role` / `kvGroup` / `cols` 要齐；`layout2d.test.ts` 对
   「每种机制 × 48 帧 × 三种宽度」做不出界、不重叠、竖线零相交的检查。
6. **导览第 3 章的族**（学习者从这里认识它）：
   - `src/lib/attention/families.ts`：把它加进 `LESSON_FAMILIES` 里**恰好一族**的 `mechanisms`——必须是第 4 步所选
     `CAPTION_FAMILY` 对应的那一族；在 `FAMILY_LAB_STAGE` 里给它一个 “Open in the Lab” 的落点（最后一个 token 上、最能看到它
     自己的阶段，不能是它的空阶段）。如果它建在另一种机制的缓存上（像 DSA 之于 MLA、QSA / MSA 之于 GQA），
     在 `FAMILY_BASES` 里登记底座（须与第 4 步的 `CAPTION_BASES` 一致）：族内存储表会把底座排在它前面，
     表下的分解说明（「它 = 底座 + Indexer K」）由 `familyStats` 算出。
   - `src/data/attentionFamilies.ts`：在那一族的 `mechanisms` 里写它的一句话（只说它自己，不点名同族的别的机制；
     「实验室里…」的数字必须是引擎的数字）。族的 Same / Changes / Saves / Costs 四行若因它而不再成立，要改写。
   - 这样之后，那一步的机制选择、Term 弹层、Lab 链接、「哪些模型在用」、「存多少、读多少」表（`familyStats` 直接读引擎）
     和概览的完整表都会自动带上它。
   - 族的图（`src/components/architecture/attention/lessonFigures3.tsx`）按机制分支的地方要补：共用 K/V 的组数
     （`GROUPS_OF`）、稀疏一族的挑选粒度、摘要一族的压缩比 / 跨层、状态一族的衰减。能不能在课程句子上**如实重算**，
     取决于它是否只改「读哪些 token」或「K/V 归谁」——否则只画结构和存储的账，并在 `numbersNote` 里说明。
   - 一种全新的思路（不属于现有六族）= 新的 `CaptionFamily` + 新的 `FamilyId`：`FAMILY_IDS`、`LESSON_FAMILIES`、
     `attentionLesson.ts` 的 `LESSON_STEP_HEADINGS`（标题）、`FAMILY_COPY`、`lessonSteps.ts` 里它的公式焦点 / 实验室阶段 /
     数字范围、一个新的图组件，以及第 2 章 `COST_LEVERS` 里它改的是哪一项（每一族都必须能从某一项到达）。
7. **要同步更新的钉住的表**：`families.test.ts`（各族成员、每种机制的 Lab 阶段）、`familyStats.test.ts`（13 行存储表与两种排序）、
   `lessonChapters.test.ts`（每种机制恰有一句）、`captions.test.ts`、`architectureTerms.test.ts`（机制数）。
8. **验证**：`npx vitest run src/lib/attention src/data src/components/architecture`，再在 dev server 和
   `vite preview` 上各跑 `node scripts/attention-lab-repro.mjs <url>` 与 `node scripts/attention-guide-repro.mjs <url>`
   （两个脚本的期望值都来自应用自己的纯模块，新机制会自动进入「13 × 6 阶段」「每个 Open in the Lab」之类的循环）。

## 演练 ②：新增推理算子/框架（例：chunked prefill、LMDeploy）

**只加讲解**（大多数情况）：`src/data/stack.ts` 找到对应层（服务/引擎/集群/硬件），加一条：

```ts
{
  id: 'chunked-prefill',
  name: 'Chunked Prefill',
  what: '把长 prompt 的 prefill 切成小块与 decode 混排，避免长 prefill 阻塞出字。',
  interview: 'PD 分离之外的另一条路：单池内缓解 prefill/decode 干扰，vLLM 已默认开启。',
}
```

**要参与数值模拟**（少数情况）：在 `src/lib/simEngine.ts` 加纯函数（写清公式假设与来源），
并在 `simEngine.test.ts` 加至少一个已知算例（如"70B FP8 权重 ≈ 70GB"这类可手算验证的数字）。
引擎全部是无副作用纯函数，UI 只是调用者——公式改错会被单测拦住。

## 演练 ③：新增评分 Provider（例：接入 Qwen DashScope）

三处各加一行，key 永不进前端 bundle：

1. `vite.config.ts` → `routes` 加 `{ prefix: '/api/dashscope', target: 'https://dashscope.aliyuncs.com', envKey: 'DASHSCOPE_API_KEY' }`
2. `src/store.ts` → `PROVIDERS` 加 preset（chatPath、defaultModel、supportsJsonMode）
3. `.env.example` / `.env.local` 加 `DASHSCOPE_API_KEY=`，重启 `npm run dev`

代理是**固定 allowlist**：不支持运行时任意 base URL，这是有意的安全设计（key 由 dev 代理注入
Authorization，UI 粘贴的 key 走 `X-User-Key` 头被代理改写，两条路都不落前端代码）。

## 扩展性靠什么保证

1. **数据驱动**：内容=数据文件，新增内容的 code review 就是一个对象的 diff。
2. **判别式联合类型**：`KVSpec`/`AttentionType` 等 union 让"新架构"成为编译器强制处理的分支——
   漏写分支编译不过；没有可靠参数就走 `unsupported` 优雅降级，杜绝伪精确。
3. **纯函数引擎 + 单测回归**：`simEngine` 28 个已知算例单测，改公式跑 `npm test` 即知有没有算错。
   `kdaEngine` 更进一步：`/kda` 页面所有数字（公式代入值、热力图、曲线、讲解文案）都由 `buildKdaTrace()`
   单一 trace 派生，讲解文案是取数函数而非字符串常量——`src/data/kda.test.ts` 会在真实 trace 上求值，
   文案与引擎一旦脱钩立即失败。想新增变体：加一个 `stepXxx` 单步函数 + `VariantId` 字面量，
   TypeScript 会在 `Record<VariantId, ·>` 处报错提示补全所有分支。
4. **溯源约定**：所有易变事实（价格/参数/规格）必带 `sourceUrl` + `asOf`，更新时知道对谁核对。
5. **验证脚手架现成**：`npm run typecheck` + `npm test` + `npm run build` 三连即完成回归。
