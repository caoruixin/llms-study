# Architecture Atlas & Attention Lab

本次目录快照为 **2026-12-07.1**，覆盖 30 个 Architecture profiles（合并同架构 Pro / Flash 规格），记录了 31 个官方权重仓库的 revision。这是按需更新的版本化快照，不是自动抓取的模型排行榜。网站使用标准英文术语；中文解释位于副标题、说明与术语表。

核验日期按条目记录：2026-09-12.1 的 22 个 profile（23 个仓库）**没有**在 2026-12-07 重读，继续保留 `verifiedOn: 2026-09-12` 和当时固定的 revision（即使仓库之后有更新，例如 DeepSeek-V4.1-Flash）；2026-12-07 新增的 8 个 profile（8 个仓库）使用当天读取的 revision。`CATALOG_VERIFIED_ON` 表示最近一次核验的日期，不表示所有条目都在那天核验过。

## 本地验收

```bash
npm ci
npm run dev -- --host 127.0.0.1
```

- 演进图（默认视图）：`/#/architecture?tab=evolution`
- 选中一个模型并显示档案：`/#/architecture?tab=evolution&model=deepseek-v41-flash`
- 模型对比（列表视图 + 对比面板）：`/#/architecture?tab=evolution&models=deepseek-v41-flash,qwen38-flash-next`
- 故事线第 4 步：`/#/architecture?tab=evolution&beat=sparse-read`
- 目录列表并筛选：`/#/architecture?tab=evolution&evo=list&vendor=qwen&feature=gdn`
- Attention 导览（默认落地）：`/#/architecture?tab=attention`；指定步骤：`/#/architecture?tab=attention&lesson=1&step=5&q=5`
- 导览第 2 章（为什么需要 KV Cache）：`/#/architecture?tab=attention&lesson=2&step=3&n=2`；第 3 章某一族并选中机制：`/#/architecture?tab=attention&lesson=3&step=5&m=msa&n=4&from=minimax-m3`
- Attention 实验室（默认状态）：`/#/architecture?tab=attention&mode=lab`
- Head Sharing / Latent KV：`/#/architecture?tab=attention&mechanism=gqa&compare=mla&trace=2&frame=45`
- Recurrent State：`/#/architecture?tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46`
- Cross-layer sharing：`/#/architecture?tab=attention&mechanism=csa2&trace=2&frame=44`
- 3D 场景（可选，按需加载 three.js）：追加 `&view=3d`；`&view=2d` 仍被接受，等同于默认的 2D 图解
- 从模型卡进入机制：`/#/architecture?tab=attention&mechanism=csa2&from=deepseek-v41-flash`

`tab`、演进页的 `model` / `models` / `evo` / `cmp` / `beat` / `vendor` / `feature`，以及 Attention 页的 `mode`、导览的 `lesson` / `step` / `q` / `h` / `m` / `n`、实验室的 `mechanism`、`compare`、`trace`、`frame`、`head`、`head2`、`view`，以及两种模式都保留的来源参数 `from` / `back` 写入 hash 路由的 query，刷新和复制链接可恢复。Attention 页显示导览还是实验室，见下文「Attention 页：Guide | Lab」。每个 tab 只拥有自己的参数（`src/lib/architectureUrl.ts` 的 `TAB_PARAMS`）；切换 tab 时丢弃目标 tab 不拥有的参数，并从页面内的 per-tab 记忆恢复该 tab 上一次的状态（包括演进页的视图与故事节拍）。机制链接带 `from=<modelId>`（仅表示来源），不把 `model` 带进 Attention tab；演进页的机制标签与故事节拍的主链接现在进入导览第 3 章对应的一族（见下文「第 3 章」与「进入一族的链接」）。

演进页的参数（`readEvolutionState` / `evolutionParams` / `evolutionLink`，未知 id 一律忽略）：

| 参数 | 取值 | 含义 |
| --- | --- | --- |
| `evo` | `map`（默认）\| `list` | 演进图，或可搜索 / 筛选的目录列表 |
| `model` | 模型 id | 选中的模型：演进图下方显示档案，列表里就地展开 |
| `models` | 逗号分隔，最多 3 个 | 加入对比托盘的模型 |
| `cmp` | `1` | 对比面板（原生 `<dialog>`）已打开；由页面打开时会 push 一条历史，所以浏览器 Back 即关闭 |
| `beat` | `baseline` \| `moe` \| `kv-compress` \| `sparse-read` \| `shared-history` \| `fixed-state` \| `beyond-attention` | 当前的故事节拍 |
| `vendor` | `VendorId` | 列表的 Provider 筛选 |
| `feature` | `TermId` | 列表的 Architecture feature 筛选（只列目录里实际用到的术语，带计数） |

旧链接保持原意：没有 `evo` 且 `models` 含两个及以上有效 id → 列表视图并打开对比面板；没有 `evo` 只有 `model` → 演进图并选中该模型。因此页面只在省略会改变含义时才写 `evo`（列表视图，或已选两个以上对比模型）。搜索文字、列表的排序方式与 Baseline 选择属于当前浏览状态，不进 URL。Trace v2 使用 8 × 6 = 48 帧；不含 `trace=2` 的旧链接按原 token 与操作语义迁移（例如原 MHA frame=37 → v2 frame=45）。`head` / `head2` 缺省为 All Heads；指定 0–3 只改变强调。实验室默认按步走（Step ▸ 前进一个阶段后停下），Auto 是显式开关；回放从同一固定轨迹读取，不累计浮点误差。快捷键在整个 tab 上生效（见下文「实验室：播放与快捷键」）；滑块、原生 select、折叠卡片可通过键盘操作，图里的方块经 Inspect 下拉框选择。

## 数据与渲染边界

| 文件 | 职责 |
| --- | --- |
| `src/data/architectureTypes.ts` | 八个观察维度、参数口径、证据、官方来源的类型 |
| `src/data/architectureModels.ts` | 模型快照、同族基线、来源与公开程度；`LEGACY`（旧计算器模型的 family / 仓库 / 前代 / 八维度）、按核验批次的 `makeAuthoring(date)`、`UNPROFILED_RELEASES` |
| `src/data/architectureVendors.ts` | `VENDORS`（展示名、中文名、官方 HF 组织、展示顺序）与 `FAMILIES`（family → vendor）；厂商由 family 派生，条目不手写厂商名 |
| `src/data/architectureRevisions.ts` | 官方仓库 revision、核验日期及权重分片存在性 |
| `scripts/architecture-revisions.mjs` | 只读脚本：查询 HF API，打印仓库是否存在、sha、lastModified、licence tag、gated、顶层文件与提交历史 |
| `src/lib/architectureUrl.ts` | 各 tab 拥有的 query 参数（`TAB_PARAMS`）与切换 tab 时的参数裁剪 / 恢复（`paramsForTab`）；演进页状态的读写；`evolutionReturn` / `evolutionReturnLink`（离开演进页的链接带走当时的状态，“Back to <模型>” 据此原样返回） |
| `src/data/architectureTerms.ts` | 全站共用的英文术语与中文解释（`TERMS`）、术语的一句大白话（`TERM_PLAIN`）、基础概念（`CONCEPTS`，独立的 `ConceptId`，不进入 feature 筛选） |
| `src/data/architectureStories.ts` | 给学习者看的那一层：每个模型的 `MODEL_STORIES`（what / why / caveat / headline）、`MODEL_MAP_META`（`mapLabel`、`predecessorKind`）、`AXIS_DELTAS`（对术语集合差异的人工覆盖）；由 `architectureModels.ts` 并入条目 |
| `src/data/evolutionStoryline.ts` | 七个故事节拍 `STORY_BEATS` |
| `src/lib/evolution/axisDiff.ts` | 八个维度相对基线的差异（按术语集合 + `delta` 覆盖）、节点徽标 `headlineBadges` / `headlineTerms`、`termFirstSeen` |
| `src/lib/evolution/timelineLayout.ts` | 演进图布局：厂商泳道、按季度分段的时间轴、标签错行与防重叠、连线、键盘邻居；`releaseDate.ts` 处理 `YYYY-MM` / `YYYY-MM-DD` |
| `src/lib/evolution/storyline.ts` · `lineage.ts` · `compareRows.ts` · `parameterFacts.ts` · `catalogText.ts` · `catalogKnown.ts` | 节拍解析、谱系链（`lineageOf` → 主链 + 分支）、对比面板的行、只列已披露口径的参数格、叙事文字的数字与跨条目引用校验、URL 允许引用的 id |
| `src/components/evolution/*` | `EvolutionMap`、`StorylineRail`、`ModelDossier`（`LineageStrip` / `AxisDiffList` / `ArchitectureStrip` / `ParameterFacts` / `ProvenanceDisclosure`）、`CatalogList`、`CompareTray`、`CompareSheet`、`evolution.css`（前缀 `arch-evo-`） |
| `src/components/architecture/Term.tsx` | `Term` / `Concept`（带虚线下划线的按钮 + 弹出解释，portal 到 `<body>` 或所在的 `<dialog>`）、纯文本的 `TermLabel`、`Glossary`（先基础概念，后架构机制） |
| `src/lib/attention/routeState.ts` | Attention 页显示导览还是实验室（`resolveAttentionRoute`）、切换时的参数裁剪（`switchMode`）、链接构造（`labHref` / `guideHref`）。不 import 实验室引擎；用到的三个常量由测试与 `engine.ts` 对齐 |
| `src/lib/attention/lesson.ts` | 导览的数值：`LESSON_FIXTURE`、`buildLesson`（每个 Head、每个提问位置的 q / 完整打分行 / 缩放 / 掩码 / 权重 / 输出，以及 Concat 与 Wᴼ）、`dotTerms` / `projectTerms`、显示格式 |
| `src/lib/attention/lessonSteps.ts` · `shortcuts.ts` | 导览的步骤模型：三章的 `LESSON_CHAPTERS`（每步的公式焦点、实验室阶段、是否用到提问词 `usesQuery`、自己的数字 `number`、可选机制 `mechanisms`）、`clampLessonState`、跨章的 `nextLessonStep` / `atStep`、URL 读写与 `lessonPath`；快捷键的判定（`resolveShortcut`：导览的 ← / →，以及带 `mode: 'lab'` 上下文的实验室键位） |
| `src/lib/attention/families.ts` | 第 3 章的六族：`LESSON_FAMILIES`（13 种机制各属且只属一族，与实验室的 `CAPTION_FAMILY` 一一对应）、`familyOf` / `familyStep` / `familyHref`（进入某机制所在那一族的导览链接）、`explainTarget`（故事节拍讲解哪种机制）、`FAMILY_LAB_STAGE` / `familyLabFrame`（每种机制的 “Open in the Lab” 落在哪一帧）、`FAMILY_BASES` / `familyTableRows`（稀疏机制各自建在哪种缓存上：DSA → MLA，QSA / MSA → GQA；族内存储表因此把底座排在它前面）。不 import 实验室引擎：演进页和速查表也用它生成链接 |
| `src/lib/attention/cacheCost.ts` | 第 2 章的计数：`projectionCounts`（不缓存 1+2+…+n、缓存 n）、`kvCellState`、`kvElementsPerToken` / `kvCacheBytes`、示例配置 `EXAMPLE_CACHE_CONFIG`。测试把它与实验室的 `memoryLedger`（MHA / GQA / MQA）逐项核对 |
| `src/lib/attention/lessonVariants.ts` | 第 3 章在课程句子上的三种重算：`sharedKvLesson`（共用 K/V）、`windowKeep` + `restrictedRow`（滑动窗口）、`topKKeep` + `restrictedRow`（Top-k）；以及只画结构用的 `blockLayout` / `chunked` / `summaryLayout` 与实验室的块大小 `LAB_BLOCKS` |
| `src/lib/attention/familyStats.ts` · `familyModels.ts` | 「存多少、读多少」表：`allMechanismStats()` 从实验室引擎读出 13 种机制在最后一个 token 的存储、每 token 增长、每步读取（不手写任何数字），`sortStats`、`decayOf`；`modelsUsing` 从目录的 `mechanisms` 派生「哪些模型在用」。`familyStats` import 引擎，只随第 3 章的 lazy chunk 加载 |
| `src/data/attentionLesson.ts` · `attentionLesson2.ts` · `attentionFamilies.ts` | 导览的全部文案（英文标题 + 中文说明）。`attentionLesson.ts`：第 1 章全部、三章的标题与第 2、3 章每一步的标题（首屏需要）；`attentionLesson2.ts`：第 2 章正文与成本式的各项 `COST_LEVERS`；`attentionFamilies.ts`：第 3 章每一族的 Same / Changes / Saves / Costs、每种机制的一句话。后两个随各自章节的 lazy chunk 加载 |
| `src/components/architecture/attention/*` | `AttentionTab`（Guide \| Lab 开关，实验室仍按需加载）、`GuidedLesson`（课程外框：章节切换、步骤条、Prev / Next、把一步的三块内容摆好）、`lessonFigures`（第 1 章七步的图与 Try it，以及各章共用的表格 / token 表头 / Try it）、`lessonFigures2` / `lessonFigures3`（第 2、3 章，各是一个 lazy chunk，带 `lesson2.css` / `lesson3.css`）、`LessonFormula`（公式条）、`attention.css`（前缀 `arch-attn-`） |
| `src/lib/attention/engine.ts` | 确定性的投影、选择、Softmax、输出、缓存记账和 State 轨迹 |
| `src/lib/attention/sceneGraph.ts` | 将本阶段轨迹转换为带对象 ID 的语义节点和有效路径，不重新计算 Attention。节点另带给 2D 布局用的语义提示，全部是新字段（`role`、`kvGroup`、token 列 `cols`、`layer`、`parts`）；原有字段（包括只在缓存条目上有值的 `group`）与改版前逐帧相同，帧带 `mechanism` / `variant` / `heads`（每个 Head 的条目、是否选中、score、weight）；都是从轨迹照抄，3D 的 `position` 不受影响 |
| `src/lib/attention/layout2d.ts` | 2D 图解的纯布局：`layoutScene(frame, { width, focus }) → { nodes, edges, bands, headers, regions, … }`，三种变体（attention / recurrent / structural），按 CSS 像素 1:1。文字宽度用 `estimateWidth` 估算（CJK≈1em、Latin≈0.55em），所以「标签不溢出」能在单元测试里证明 |
| `src/lib/attention/captions.ts` · `src/data/attentionCaptions.ts` | 每种机制 × 每个阶段的说明（13 × 6）：`captionFor(id, stage)`、`stageIsEmpty(id, stage)`；六个家族模板 + 机制覆盖、空阶段表、工具栏的机制分组、保真徽标的一句话解释 |
| `src/lib/attention/playback.ts` | 帧的步进：`nextFrame(ids, frame, dir)`（跳过对屏幕上**所有**面板都为空的阶段）、`frameOf(t, stage)` |
| `src/lib/attention/formulaFocus.ts` | 公式条：`ATTENTION_THEORY[id].equation`（已核验的原文，不改）的每一行、每个 `; ` 子句在哪些阶段点亮、用哪种角色色；形状由测试与原文对齐 |
| `src/lib/attention/format.ts` | `fmt` / `formatBytes` / `formatWeight` |
| `src/data/attentionTheory.ts` | 13 种机制的官方章节、已实现过程、省略项和教学公式 |
| `src/lib/kdaEngine.ts` | 已有 GDN / KDA 数值核；实验室复用其中的状态更新函数 |
| `src/components/ModelEvolution.tsx` | 演进页的编排层：状态全部来自 URL（`readEvolutionState`），组合 `src/components/evolution/*` |
| `src/components/architecture/attention/lab/AttentionLab.tsx` | 实验室的组合层（hero、工具栏、播放条、面板、增长图）与全 tab 快捷键监听；`lab.css`（前缀 `arch-lab-`）只随这个 lazy chunk 加载 |
| `…/lab/useLabPlayback.ts` | 播放头、URL 对账（外部导航 / 自己的写回 / 400 ms 合并写回）、Auto、视图与 Head 焦点。Auto 的阶段内进度是一个小 store，不是 React state，面板不会随它重渲染 |
| `…/lab/LabToolbar.tsx` · `PlaybackBar.tsx` | 机制选择（由简到繁，按解决的问题分组）、对比、2D / 3D 切换、「Start with plain attention (MHA)」；Step / Prev / Token、Auto、速度、滑块、读数、快捷键提示与说明面板 |
| `…/lab/LabPanel.tsx` | 一种机制的面板：标题与保真说明 → 阶段与 token 导航 → 图 + 图例 → This step → Go deeper |
| `…/lab/SceneDiagram2D.tsx` · `Legend.tsx` · `labColors.ts` | 默认渲染器：按 `layoutScene` 画出的 SVG（不缩放、不依赖动画）；图例与颜色语义 |
| `…/lab/StepExplainer.tsx` · `LabFormula.tsx` | 「This step · 这一步」：本机制本阶段的说明、公式条、当前 Head 的 score / weight 行、三个读取统计 |
| `…/lab/DeepDive.tsx` · `WeightsTable.tsx` · `MatrixView.tsx` · `MemoryLedgerView.tsx` | 「Go deeper · 深入」：内存账本、张量检查器、操作路径、稀疏索引、全 Head 权重表、中间张量、输出合并、存储对象、公式与固定矩阵、理论对齐、阅读须知（全部默认收起） |
| `…/lab/GrowthChart.tsx` | State growth：自带控件与状态，可单独嵌入。导览第 2 章没有嵌它（它的样式在只随实验室加载的 `lab.css` 里），而是用同一套记账的纯函数：`cacheCost.ts` 与 `memoryLedger` 由测试逐项核对 |
| `…/lab/Scene3D.tsx` · `src/components/architecture/TraceScene.tsx` | 可选的 3D 场景（`view=3d`）：three.js、OrbitControls、raycast 选择和资源释放；`animate={false}` 时为静态画面 |
| `src/data/attention.ts` | 13 种机制的速查表与实验室入口 |

数值内核不依赖 React 或 Three.js。`AttentionTrace v2 → AttentionStep → HeadTrace / MergeTrace / IndexTrace / stageStorage` 记录所有 Heads、输出合并、选择归属与逐阶段存储快照。`buildSceneFrame` 生成语义节点与本阶段允许的边；2D 图解、3D 场景、Inspector、Weights 与账本读取同一轨迹。普通机制只显示一个实际计算层；CED / CSA2 使用独立的跨层结构轨迹，不借用 MLA 输出。全 Heads 总览为默认，焦点不会隐藏其他 Heads 的计算。

所有面板使用共享阶段时钟。节点 ID 含存储对象与所属 Head / Group，点击其他缓存行能读取该行真实张量。3D 场景里粒子沿可见连线的同一条 QuadraticBezierCurve 运动，合并路径按 Head Output → Concat → Wᴼ 的依赖顺序运动；暂停冻结运动，回放不累计数值误差。动画速度不是吞吐量。

Three.js 只在读者选择 3D 场景（`view=3d`）时加载，默认不请求。每次更新释放旧 geometry、material；卸载清理 RAF、ResizeObserver、DOM listeners、OrbitControls、WebGLRenderer 与 context。浏览器后台暂停 Auto。开了「减弱动态效果」的读者也可以选 3D，得到静态画面（没有粒子、没有相机阻尼）；WebGL 初始化失败或 context lost 时回到 2D 图解并给出一行提示。3D 的标签为屏幕空间 DOM（保持 10px，放大会互相遮挡；可读的图是 2D 图解），canvas 为 `touch-action: pan-y`，纵向拖动滚动页面。

旧 `ModelSpec` / `KVSpec` API 保持兼容。目录用 `legacyModelId` 引用旧条目；V4.1、Qwen3.8 等复杂架构不会自动进入旧显存计算器。修正原始 Llama 3 的 8K context 和 DeepSeek V3 的权重许可证，不改变旧计算器公式。

## Attention 页：Guide | Lab

Attention 页有两种体验，顶部的 **Guide · 导览 | Lab · 实验室** 开关切换：

- **Guide**（默认）：面向学习者的分步课，共三章：第 1 章讲一个 Head 怎么算（7 步），第 2 章讲为什么需要 KV Cache、它有多大（5 步），第 3 章把 13 种机制按「解决什么问题」分成六族（概览 + 六族 + 回顾，8 步）。顶部是章节切换（Chapter 1 · 2 · 3，当前章 `aria-current`），步骤条显示当前章的步骤；一章最后一步的 Next 进入下一章第一步，一章第一步的 Prev 回到上一章最后一步。第 2、3 章各是一个 lazy chunk，第 1 章的首屏不带它们。第 1 章 “How one head computes attention · 一个 Head 怎么算” 共七步：① Tokens become vectors ② Three roles: Q, K, V ③ Score = Q · K ④ Causal mask ⑤ ÷√d, then softmax → weights ⑥ Weighted sum of V → output ⑦ Four heads, then Concat → Wᴼ。每一步是同样的四块：图（由课程数值生成）、一段中文说明、公式条（整条 `Attention(Q,K,V) = softmax(QKᵀ/√d + mask) · V`，本步的项点亮、其余变淡，外加本步的张量形状与真实模型的尺度）、一个 “Try it · 试一试”。每一步标出它对应实验室的哪个阶段。不自动播放；不使用 WebGL、KaTeX 或 framer-motion；Reduce Motion 下所有状态变化都是即时的。
- **Lab**：Trace v2 实验室，13 种机制的同一套计算。导览模式下不请求实验室的 chunk；three.js 只在实验室里选择 3D 场景时才请求。详见下文「实验室：2D 图解、说明、播放」。

### 路由（`src/lib/attention/routeState.ts`）

`resolveAttentionRoute(params)` 按顺序判断：

| 顺序 | 条件 | 结果 |
| --- | --- | --- |
| 1 | `mode=guide` 或 `mode=lab` | 按 `mode` |
| 2 | 有 `lesson` | Guide |
| 3 | 有 `mechanism` / `compare` / `head` / `head2` / `view` 之一，或 `frame` 按实验室的读法大于 0（Trace v2 为 1–47；不带 `trace=2` 的旧链接为 1–39） | Lab |
| 4 | 其余 | Guide |

所以 `?tab=attention` 和 `?tab=attention&trace=2&frame=0`（实验室为自己的默认状态写回的 URL，旧书签）进入导览；Guide 出现之前的所有深链接仍然打开实验室并保持原状态，包括本文档「本地验收」里的每一条带 `mechanism` 的链接、演进页旧的机制标签与故事节拍链接（`mechanism=X&from=…`，现在是档案里的次要 “Lab ↗” 链接）、`trace=2&frame=17`、不带 `trace` 的旧链接、`view=2d`、`head=`。

| URL | 模式 |
| --- | --- |
| `tab=attention` | Guide，第 1 步 |
| `tab=attention&trace=2&frame=0` | Guide（并把残留的 `trace` / `frame` 去掉） |
| `tab=attention&lesson=1&step=5&q=3` | Guide，第 5 步，提问词 t3 |
| `tab=attention&mode=lab` | Lab，默认状态 |
| `tab=attention&mechanism=kda&trace=2&frame=45` | Lab |
| `tab=attention&mechanism=gqa&compare=mla` | Lab |
| `tab=attention&mechanism=csa2&from=deepseek-v41-flash` | Lab |
| `tab=attention&trace=2&frame=17` · `tab=attention&frame=37` | Lab |
| `tab=attention&view=2d` · `tab=attention&head=3` | Lab |
| `tab=attention&mode=guide&mechanism=kda` | Guide（`mode` 优先） |
| `tab=attention&lesson=2&step=3&n=2` | Guide，第 2 章第 3 步，提示词长度 2 |
| `tab=attention&lesson=3&step=6&m=csa2&from=deepseek-v41-flash` | Guide，第 3 章「压缩并共享历史」一族，选中 CSA2，并显示 “← Back to DeepSeek-V4.1-Flash” |
| `tab=attention&lesson=3&step=7&m=kda&mechanism=mla&frame=45` | Guide（`lesson` 优先；实验室的 `mechanism` 等参数被去掉） |

- **实验室里的 URL 总带 `mode=lab`。** 实验室挂载约 400 ms 后会自己写回 `trace=2&frame=N`；回到第 0 帧或关掉 2D 视图后，URL 里就不再有任何「只属于实验室」的参数，按规则 4 会被当成导览。因此经开关进入实验室时写 `mode=lab`，从旧链接进入时由 `AttentionTab` 用 replace 补上 `mode=lab`（状态不变，只多一个参数）。
- **切换模式会去掉另一种模式的参数**（`switchMode`）：导览的 URL 里没有 `trace` / `frame`，实验室的 URL 里没有 `lesson` / `step`；`from` 保留。页面内记住两种模式各自的上一次状态，来回切换时恢复。
- **历史记录**：模式内的更新用 replace；切换模式 push 一条，所以浏览器 Back 回到刚才的课程步骤。下方「机制速查」表格的 Open lab（`openMechanism`）写 `mode=lab&mechanism=<id>`。
- 导览参数：`lesson`（章，1–3；不存在的章回到第 1 章）、`step`（从 1 起，越界夹到该章的首 / 末步）、`q`（提问词，1–6，对应界面上的 t1–t6，默认 5 即「它」）、`h`（Head，0–3，对应 H0–H3，只在第 1 章第 7 步使用，默认 0）、`m`（第 3 章某一族里选中的机制，只在那一族的步骤上有意义）、`n`（这一步自己的数字：第 2 章第 3 步的提示词长度 1–5、默认 4；第 3 章窗口一族的窗口大小 1–6、默认 3；稀疏一族的 Top-k 1–6、默认 2）。`q` / `h` / `m` / `n` 为默认值时不写入 URL。非法或越界的值被夹到最近的合法值；不属于这一步的 `m` / `n`（别的族的机制、没有数字的步骤上的 `n`）被丢掉，并把 URL 改写成页面实际显示的状态。换步时 `q` / `h` 跟着走，`m` / `n` 从新一步的默认值开始。
- `from` 与 `back` 是来源信息，不属于任何一种模式（切换 Guide / Lab、课程内换步都保留）：`from` 是链接所属的目录模型 id；`back` 是点下链接那一刻演进页自己的参数（`evolutionReturn(params)`，如 `model=…&models=…&evo=list&beat=…`，整体作为一个参数值编码）。族的步骤据此生成 “← Back to <模型>”。因为都在 URL 里，刷新后仍然有效。
- `m` 故意不是实验室的 `mechanism`：`mechanism` 是「这是一条实验室链接」的标记，导览的 URL 里不能有它（有的话 `lesson` 仍然优先，随后被去掉）。
- 步骤没有用到提问词时（第 2 章第 3–5 步、第 3 章回顾），图里不出现 token 选择器，句子条也不标出提问词；`q` 仍留在 URL 里，回到用它的步骤时继续生效。
- 应用内进入实验室的新链接用 `labHref(id?, { frame, compare, from, … })`（带 `mode=lab`）；`attentionLabLink` 保持原样（不带 `mode`，靠 `mechanism` 进入实验室）。进入导览某一步用 `guideHref({ lesson, step, q, h, m, n, from })` 或 `lessonPath(state, from)`；进入某种机制所在的一族用 `familyHref(id, { from })`。

### 课程数值与保真说明（`src/lib/attention/lesson.ts`）

界面顶部有一行固定说明：**Teaching values, not model weights · 教学数值，不是真实模型权重——数字是为了能手算而设计的，计算步骤和真实模型一样。**

- 句子：「小猫 追 老鼠 因为 它 饿」（t1–t6），默认提问词是「它」。向量 4 维，四个位置起了名字：animal 动物 / doer 主动方 / action 动作（「饿」这种状态也放在这一维）/ link 连接词。
- 词向量的每个数最多一位小数；W_Q / W_K / W_V 全部是整数矩阵，所以 q / k / v 仍是一位小数，每个分数是四个两位小数乘积之和，可以手算；√d = 2。Wᴼ 是 4 × 16，只含 0、0.5、1。
- 四个 Head 各有一个明确的意图，并且对「它」各自最关注一个不同的词：H0 “Who is it? · 指代” → 小猫（0.59），H1 “What happened? · 动作” → 追（0.73），H2 “Who else? · 另一方” → 老鼠（0.54），H3 “Linking word · 连接词” → 因为（0.71）。第 1–6 步始终用 H0；第 7 步并排显示四个 Head。
- 手算示例（H0，提问词「它」）：q = [1.0, 2.0, −1.0, −1.0]，k(小猫) = [1.0, 1.8, 0.0, 0.0]，分数 = 1.0×1.0 + 2.0×1.8 + (−1.0)×0.0 + (−1.0)×0.0 = 4.6；整行分数 [4.6, −0.6, 1.4, −1.1, 2.5, −0.7]，÷2 后 [2.3, −0.3, 0.7, −0.55, 1.25, −0.35]，「饿」被掩码，Softmax 得 [0.594, 0.044, 0.120, 0.034, 0.208, 0]。
- **真实的部分**：投影（列向量约定 `y = W x`）、点积、÷√d、因果掩码、Softmax、对 V 加权求和、Concat、Wᴼ。`buildLesson` 为每个提问位置计算**全部六个** token 的分数（包括还没出现的），掩码这一步才有东西可挡；因果行与实验室引擎的 `attend` 在前缀上逐数一致（测试核对）。
- **为讲解而做的简化**：维度有名字，且投影后仍在同一组有名字的维度里（真实模型的维度没有名字）；词向量里已经带了一点句子信息（「小猫」是主动方），真实模型里这来自位置编码和前面的层；四个 Head 的意图是手工设计的；课程里没有位置编码，所以没有「看前一个词」这种按位置工作的 Head（H3 找的是连接词，对「它」来说恰好是前一个词）；每个 Head 用 4 维、Concat 为 16 维再投影回 4 维（与实验室相同的扩张式教学投影）；省略 bias、Residual、归一化和 FFN。部分（Head，提问词）组合的权重接近平均，表示这个 Head 对这个词没有明显偏好。
- 课程用自己的句子和数值，不复用实验室的 8 个 token：两边的数字因此不会被误认为应当相同。`lesson.ts` 不 import 实验室引擎（导览 chunk 里不带引擎），自带的 `project` / `softmax` 由测试与引擎的同名函数逐数核对。

### 第 2 章：Why a KV cache · 为什么需要 KV Cache（`lesson=2`）

沿用第 1 章的句子和数值（同一个 `buildLesson(LESSON_FIXTURE)`），计数来自 `cacheCost.ts`：

| 步 | 标题 | 图与 Try it |
| --- | --- | --- |
| 1 `generate` | Generation is one token at a time · 生成是一个一个来的 | 当前 token 一个 Q，要用到它和它之前所有 token 的 K、V；最后一行是第 1 章 H0 的权重。Earlier / Later（或点 token）挪动当前 token（`q`） |
| 2 `recompute` | Recomputing vs. remembering · 重算还是记住 | 每行是生成的一步：`K·V` = 这一步新算的，`✓` = 从缓存里读的（`kvCellState`）。「No cache / With cache」切换，合计 1+2+…+n 对 n，另有更长序列的表（`RECOMPUTE_LENGTHS`）；「为什么可以存」用课程里 k(小猫) 在第 1 步和第 n 步是同一个向量来说明 |
| 3 `prefill` | Prefill and decode · 预填充与逐个生成 | 第 1 章的掩码三角形分成两段：前 `n` 行 Prefill 一次填满，其余每步一行；下面是缓存条目。Shorter / Longer prompt 挪动分界（`n`，1–5，默认 4） |
| 4 `cost` | What the cache costs · 缓存有多大 | 公式 `层数 × head 数 × 每个 head 的维度 × 2`；示例配置（40 层 × 64 head × 64 维、FP16 → 每 token 640 KiB、8,192 token 5 GiB）标注 “Theoretical estimate” 与 “Example configuration · 为了好算取的整数，不是照某个模型的配置写的”；「并发 × 上下文」的大小表；滑块选上下文（1K–1M）、下拉选并发 |
| 5 `levers` | So what would you change? · 那可以改哪里 | 成本式的每一项是一个按钮（`COST_LEVERS`）：留下的 token 数 → 窗口 / 摘要 / 状态三族，层数 → 摘要一族（跨层共享）以及状态、窗口两族（让一部分层根本不存逐 token 的缓存），K/V 份数 → 共用 K/V 与 latent（所有 head 共用一条），每份大小 → latent，每个数的字节数 → 不是注意力机制；另一条式子「每一步读多少」→ 稀疏一族，并标明它省的是计算、不是存储。章末回顾与进入第 3 章的链接 |

- 「不缓存 n(n+1)/2 次」数的是**一层里为多少个 token 算 K/V**；课文写明真实模型有很多层，没有缓存时整段前缀要在每一层重算。
- 「缓存为什么成立」有一条测试：用句子的任意前缀重建课程，前缀里每个 token 的 K、V 以及已经算出的每一行权重和输出，与整句的结果逐数相同。
- 成本公式与实验室的记账一致：`kvCacheBytes` 对 MHA / GQA / MQA 在多种长度、层数、并发下等于 `memoryLedger` 的字节数。示例配置是为了好算而取的整数，文案和测试都不把它归到任何目录模型名下；最初用的 32 × 32 × 128 恰好是一个知名 7B 模型的形状（QA 第 1 轮指出），已换成不与具体模型重合的 40 × 64 × 64。
- 「旧 token 的 K/V 不会变」写明了适用范围（每一层都是因果注意力的解码器）；课程只有一层，演示框里也说明了这一点。Decode 的顺序按实验室的 Prepare Memory → Score 写：先把新 token 的 K/V 追加进缓存，再用它的 Q 读缓存（包括它自己的）。`CONCEPTS.decode` 同步改成这个顺序。

### 第 3 章：How attention evolved · 注意力怎么演进（`lesson=3`）

概览一步 + 每族一步 + 回顾一步。六族就是实验室说明文字的六个家族（`CAPTION_FAMILY`），成员完全相同；工具栏的八个分组各自落在一族之内。压缩 / 共享历史这一线（CSA / HCA / CSA2）是独立的一族，与演进页故事线里「稀疏读取」「压缩并共享历史」是两个节拍一致。

| 步 | 族（`FamilyId`） | 机制 | 在课程句子上重算的 | 这一步自己的参数 |
| --- | --- | --- | --- | --- |
| 2 | A `share` · Share K/V across heads · 多个 Head 共用 K/V | MHA（基线）、MQA、GQA | 是：`sharedKvLesson` | `m`（默认 GQA） |
| 3 | B `latent` · Store something smaller · 存得更小 | MLA | 否：结构 + 存储的账 | — |
| 4 | C `window` · Keep only a window · 只留一段窗口 | SWA | 是：`windowKeep` | `n` = W（默认 3） |
| 5 | D `sparse` · Read only what matters · 只读选中的 | DSA、QSA、MSA | 是：`topKKeep` | `m`（默认 DSA）、`n` = k（默认 2） |
| 6 | E `summaries` · Compress and share history · 压缩并共享历史 | CSA、HCA、CSA2 | 否：结构 + 存储的账 | `m`（默认 CSA） |
| 7 | F `state` · Replace the cache with a state · 用固定大小的状态代替缓存 | GDN、KDA | 否：结构 + 存储的账 | `m`（默认 GDN） |

概览一步从上到下：六族的「改了这张图的哪里」卡片（放在最前面，先给出框架）→ 第 1 章的基线图 → Try it（排序）→ 13 行的完整表（放在一个展开块里：宽于 700px 时默认展开，手机上默认收起；点任何一种排序都会展开它）。

每个族的步骤从上到下：（从演进页进来时）“← Back to <模型名>” → 前 / 后对比图（第 1 章的缓存网格：每个 head 一行、每个 token 一格，对比这一族改过的样子）→ 标签（“Recomputed on the lesson sentence” 或 “Structure only”）→ 数字表或结构读数 → Try it → **Same / Changes / Saves / Costs** 四行 → 这一族每种机制的一句话（名字是 `Term` 弹层）、“Open in the Lab · 在实验室里看”、“Where models use it · 哪些模型在用” → **Storage and reads at a glance**（本族机制对比 MHA；稀疏一族另把每种机制的底座排在它前面，标 “base of …”）。

稀疏一族的文案与表必须同时成立：稀疏读取本身不省存储（主缓存仍保留每个 token，另存一份 Indexer K），而表里 DSA / QSA / MSA 每 token 的字节数比 MHA 小，是因为它们的底座缓存本来就小。所以 Costs 写的是「和它自己的底座比（DSA 的底座是 MLA，QSA / MSA 的底座是 GQA），存储没有省」，表下有一段由 `familyStats` 算出的分解：DSA 12 B = MLA 8 B + Indexer K 4 B；QSA 33 B = GQA 32 B + Indexer K 平均 1 B；MSA 36 B = GQA 32 B + Indexer K 4 B（`families.test.ts` 用引擎的账本逐长度核对「主缓存 = 底座、多出来的全是索引」）。窗口一族的表下注明实验室的 SWA 用 2 组 K/V（3 × 2 × 8 × 2 B = 96 B），而上面的图沿用第 1 章的四行。

**三种重算的规则（`lessonVariants.ts`，都有独立 oracle 的测试：每行和为 1、读不到的 token 恰为 0）**

- 共用 K/V：Head 按顺序平均分组（与引擎的 `headToKV` 相同），同组的 Head 借用组里编号最小的那个 Head 的 W_K / W_V，各自的 W_Q 不变。组数 4 时就是第 1 章。课文写明真实模型的共用 K/V 是带着共用训练的，这些数字只说明「共用之后各 Head 仍然不同」。看点：全部共用一份 K/V 时，「它」在四个 Head 里仍然分别最关注 小猫 / 追 / 老鼠 / 因为。
- 窗口：把早于 `t−W+1` 的 token 的分数改成 −∞ 再 softmax（与实验室 SWA 的读取范围相同）。看点：提问词「它」在 W ≥ 5 时最关注「小猫」（0.59）；W ≤ 4 时「小猫」在窗口外、权重为 0，最大权重落到「它」自己。实验室的窗口 W = 3 是默认值。
- Top-k：只保留看得见的 token 里分数最高的 k 个（并列时靠前的优先，与引擎的 `topK` 相同）再 softmax。**这个小例子直接用 H0 自己的分数来挑**；课文写明真实的索引器是另一个单独的小网络，有自己的 Q 和 K，名单由多个 Head 共用。看点：k = 2 时「它」读「小猫」「它」，权重 0.74 / 0.26，丢掉的权重 0.20。

latent、摘要、状态三族不重算数字（各自需要另一组教学数值，实验室里有完整计算）：图里只有结构——每格变小、几个 token 并成一条摘要（块大小取实验室的 `LAB_BLOCKS`，由测试与引擎的候选块 / 存储区对齐）、四层共用一份 Global KV、每个 Head 一个 d × d 的状态（衰减系数 α 读自实验室的轨迹）——以及存储的账。状态一族的公式栏原样显示 `ATTENTION_THEORY` 里已核验的更新式。

**「存多少、读多少」表（`familyStats.ts`）**。数字全部读自实验室引擎，不手写：

| 列 | 来源 |
| --- | --- |
| Stored per new token | `memoryLedger(id, L)` 在长上下文处的斜率（L = 1024 起、跨 4 个 token 取平均，块机制因此是平均值）；状态机制写成 “Fixed state, no per-token growth”（不写成 0 字节），窗口机制写成 “Nothing more once the window is full” |
| Read per step | 实验室轨迹最后一个 token（t8）上每个 Head 实际选中的条目数；CSA / HCA 另分出「几条摘要 + 几个窗口 token」；GDN / KDA 为「不读缓存，读自己的状态」；CSA2 为 Structure only |
| Grows with context? | 由上一列的种类得出 |

除 CSA2 外都只算一层（实验室主场景也只计算一层）；CSA2 讲的是四层之间的共享，算的是四层合计并另给每层的数。表下注明这是实验室教学配置的数字（4 个 head、每个 4 维；K/V 与索引 FP16、状态 FP32），不是任何真实模型的数字。当前的 13 行（每 token 字节数 / t8 时合计 / 每步读取）钉在 `familyStats.test.ts`：MHA 64 B · 512 B · 8，MQA 16 · 128 · 8，GQA 32 · 256 · 8，MLA 8 · 64 · 8，SWA 0（窗口）· 96 · 3，DSA 12 · 96 · 2，QSA 33 · 264 · 4，MSA 36 · 288 · 4，CSA 6 · 88 · 4，HCA 2 · 40 · 4，CSA2 12（四层，每层 3）· 224 · 结构，GDN / KDA 固定状态 256 B。手机上这张表每种机制一张小卡片，不横向滚动。

**进入一族的链接**

- 演进页的机制标签（`MechanismChips`）：主链接 “Explain · 讲解 →” = `familyHref(id, { from: 模型 id })`；档案里每种机制另有一个次要的 “Lab ↗”（`attentionLabLink`，仍是 `mechanism` + `trace=2&frame=45` + `from`），列表行里只有讲解链接。
- 故事节拍：主链接 “Explain · 讲解 →” 讲的是这一拍引入的机制（`explainTarget(beat.lab)`：baseline → GQA，kv-compress → MLA，sparse-read → DSA，shared-history → HCA，fixed-state → KDA），`from` 是这一拍的起点模型；“Lab ↗” 仍打开原来的对比。
- Attention 页下方「机制速查」：每行保留 Open lab，新增 “Explain · 讲解 →”。
- `from` 是有效的目录 id 时，族的步骤顶部显示 “← Back to <模型名>”。它回到演进页**离开时的状态**（视图、选中的模型、对比选择、故事节拍）：链接带着 `back`，`evolutionReturnLink(back, from)` 只认演进页自己的参数；没有 `back` 的手写链接回到 `tab=evolution&model=<id>`。`from` / `back` 在课程内换步、换机制、换章时保留，“Open in the Lab” 也带着它们。
- “Open in the Lab” 落在实验室最后一个 token（t8）上、最能看到这种机制自己的那个阶段（`FAMILY_LAB_STAGE`）：MHA / MQA / GQA / MLA → Score（frame 45），SWA / CSA / HCA → Prepare Memory（43），DSA / QSA / MSA / CSA2 → Route（44），GDN / KDA → Write（46）；测试保证不落在该机制的空阶段上。
- 「哪些模型在用」= `modelsUsing(id, ARCHITECTURE_MODELS)`：目录里把该机制列进 `mechanisms` 的模型，厂商原话在前、本目录归类（界面标 `classified`）在后，再按发布日期从新到旧，最多 3 个；MHA、MQA 目前没有目录模型列出，显示一句说明。

**文案约束（`lessonChapters.test.ts`）**：第 2 章不点名任何机制；每一族的文案只能出现本族机制、基线 MHA，以及稀疏一族各机制的底座（`FAMILY_BASES`，与实验室说明的 `CAPTION_BASES` 相同：DSA → MLA，QSA / MSA → GQA）的名字；每种机制恰有一句、且只属于自己的族；不出现「首创 / 第一个 / 最早 / 率先 / first / earliest」之类的说法；引用目录数字的四句（Llama 3 70B 的 64 / 8、DeepSeek-V3 的 512 + 64 = 576、DeepSeek-V3.2-Exp 的 top-2048、Qwen3.5 每 3 层 GDN 配 1 层注意力）里的每个数都必须出现在演进故事线对应节拍的文字里（后者由 `storyline.test.ts` 与目录条目核对）；写「实验室里…」的数字（W = 3、Top-2、α = 0.8、2 / 4 个 token 一条摘要…）与引擎的常量或轨迹核对。

### 交互与无障碍

- 章节切换（三个按钮，当前章 `aria-current="true"`；换章回到该章第 1 步，提问词保留）。
- 走到头会失效的步进按钮（第 1 章掩码步、第 2 章第 1–3 步的 Earlier / Later、Shorter / Longer）用 `aria-disabled` 而不是 `disabled`：按钮在自己有焦点时被禁用会让键盘焦点掉到 `<body>`，下一次方向键就会换步。到头后它仍可聚焦，只是不再动作（`StepperButton`）。
- 写进 URL 的数字（窗口大小、Top-k、提示词长度、步进按钮移动的提问词）先更新本地值再写 URL（`useEagerNumber`）：URL 的提交在 router 的 transition 里，直接绑定 URL 的控件在连按时会读到旧值而漏掉几步。外部来的值（链接、Back）在手离开控件后照常生效。
- 步骤条（当前章的步骤，当前步 `aria-current="step"`）、图下方的 Prev / Next（内联，不固定在底部；跨章时按钮写明 “Next · Chapter 2”）、“Step 3 of 7”。
- 键盘 ← / → 在整个 tab 上换步；以下情况不处理：按着修饰键、事件已被处理（`defaultPrevented`）、目标是 input / select / textarea / 滑块、在 `[role=tablist]`（页面顶部的 tab 条自己用方向键切换）或对话框 / 弹层内。判定在纯函数 `resolveShortcut` 里。
- 换步后焦点移到该步标题（经步骤条、Prev / Next、方向键、章节切换，或图里的链接——例如成本式里的「去这一族」、概览里的族卡片、速查表的 Explain）；只有标题不在可视区域（或被吸顶导航遮住）时才滚动。`aria-live="polite"` 的播报三章都带章号（“Chapter 1, Step 3 of 7: Score = Q · K”、“Chapter 3, Step 4 of 8: Keep only a window”），从第 2 章退回第 1 章时也是如此。
- 第 2、3 章的滑块（上下文长度、窗口大小、Top-k）和下拉框自己处理方向键，不会换步；高度不低于 40px。
- 每张图的表头都是六个 token 按钮：点任何一个就把它设为提问词（写入 `q`），所有步骤按它重算。
- 图主要是表格（数字本身就是文本）；连线图、三角掩码图和堆叠条带 `role="img"` 与文字摘要。颜色角色全课一致：Q、K、V、score / weight、output 各一种颜色；被掩码的区域用斜线底纹并写明 −∞，不单靠颜色。
- Q、K、V、attention head、dot product、softmax、causal mask、attention weight 加入 `CONCEPTS`，在课文首次出现处是可点开的 `Concept`。第 2 章用到已有的 KV Cache / Prefill / Decode / FP8；第 3 章新增三个基础概念：`latent`（Latent Vector）、`sliding-window`、`state-matrix`，并用到已有的 `top-k`。它们只加进 `CONCEPTS`，不进 `TERMS` / `MechanismId`。

## 实验室：2D 图解、说明、播放

### 渲染器：2D 默认，3D 可选

- 默认渲染器是 **2D 图解**（`SceneDiagram2D`），对所有人一样，包括开了「减弱动态效果」的读者；它不含任何动画。`view=3d` 选择 three.js 场景，`view=2d` 等同于不写。工具栏的两段开关是「2D diagram · 2D 图解 | 3D scene · 3D 场景」。
- 2D 布局不复用 3D 的坐标。`layoutScene` 按节点的语义角色摆放，三种变体：
  - **attention**（MHA / MQA / GQA / MLA / SWA / DSA / QSA / MSA / CSA / HCA）：一张共享的 token 列网格，数据自上而下：token 表头 → 输入 x[t] → Cache（每个 KV 组一行，行首是 W_K·W_V 投影；压缩机制为摘要行 + 窗口行；窗口机制多一行 Evicted；有索引器 / 压缩缓冲的多一行细条）→ Route（仅有选择节点的机制）→ Score / weights（每个 Query Head 一行，行首是 Q）→（latent 机制的 Σ w·c）→ Head outputs → Concat → Wᴼ → Attention output。标签在轴上（列表头、行首），不在每个格子上。
  - **recurrent**（GDN / KDA）：每个 Head 一列，K/V → Decay → State（4×4 热力格）→ Predict → Write → Q → Output；写回 State 是唯一向上的边，画成列右侧的回环。
  - **structural**（CSA2）：共享存储一行在上，下面是「层 × 角色」网格，图上写明 Structure only。
- 连线：缓存格 → 权重格是 token 列内的竖线，走每个格子右侧预留的 lane，同列不同 Head 各占一条 lane，所以按构造不会交叉。粗细 `1 + 6·w/max`、不透明度 `0.3 + 0.7·w/max`，**相对本行最大值**（教学权重接近均匀，绝对编码看不出差别）；权重数字印在格子里。Score 阶段虚线、Aggregate 阶段实线。一帧不超过 12 条路径时画全部 Head 的连线，否则只画一个 Head 的（焦点 Head；没有焦点时画 H0 并提示「Pick a head to see its connections」），其它 Head 的权重仍以条形留在各自的行里。
- 颜色语义（`labColors.ts`，图例里逐条解释）：Head = 色相（原有四色）；KV 组 = 位置（缓存的一行）+ 行首的括注（`H0·H1 share · 共享`），不用色相；存储类型 = 填充图案（图里的格子和内存条用同一套）；权重 = 粗细 + 条形；还没算到 = 灰框；未到达的 token = 斜线底纹并写明 `mask = −∞`；被淘汰 = 虚线框加斜杠；稀疏选择 = ✓ / ×。
- 交互：点任何方块 = 选中它（与 Inspect 下拉框是同一个选择，并打开 Go deeper 里的 Tensor inspector）；点 token 列 = 切到该 token；图例里的 Head 色块 = 焦点。SVG 是 `role="img"` 加每一步的文字摘要，方块不是 tab 停靠点——键盘路径是 Inspect 下拉框；Go deeper 的 Operation paths 是完整的文字等价物。
- 根节点保留 `data-testid="scene-<mechanism>"`、`data-stage`、`data-edge-count`（语义路径数，等于 `buildSceneFrame(...).edges.length`）、`data-active-heads`，另有 `data-drawn-edges`、`data-strand-head`、`data-variant`。
- 390px：图宽约 352px → 行首 56px、八列各约 37px；权重显示两位小数（`.12`）。token 表头不用省略号截断：列宽放得下就写全（`Cache` 在 360px 手机上也写全），放不下用 `layout2d.ts` 里写好的短写（`TOKEN_SHORT`：`Attention` → `Attn`），再放不下就只留 `t5`；完整的 token 在 tooltip 和按钮的无障碍名称里。图上方的 token 按钮条按面板宽度（container query）做同样的切换，窄到放不下八个 40px 按钮时折成两行。图不设固定高度、不拦截触摸，页面在图上可以正常滚动。

### 每种机制自己的说明

`captionFor(id, stage)` 返回本机制在本阶段的说明：只讲屏幕上这一种机制，用导览的词汇（Q、K、V、score、mask、softmax、weights、output）。文案在 `src/data/attentionCaptions.ts`，是对 `attentionTheory.ts` 与原有阶段说明的改写和具体化，不新增行为；其中的数字（窗口 3、Top-2、α = 0.8 …）是实验室的教学数值。

给一种机制加 / 改说明：

1. 在 `CAPTION_FAMILY` 里把它归入一个家族（dense / latent / windowed / sparse / compressed / recurrent），家族模板给出成员共有的阶段；
2. 在 `OVERRIDES[id]` 里写它不同的阶段（0–5）；可以六个都写；
3. 对它为空的阶段写进 `EMPTY_STAGES[id]`，并在那个阶段的说明里讲清「为什么这一步对它是空的」（要出现机制名）；
4. 说明里只能出现它自己的名字；确实是「和 X 一样，只是…」的，把 X 写进 `CAPTION_BASES[id]`；Structure only 的机制（目前只有 CSA2）不能把 score、权重、数值说成「算出来 / 显示出来」的东西，只能出现在「不计算也不显示 …」这样的否定句里；
5. 把它加进 `MECHANISM_GROUPS` 的一个分组（决定工具栏里的位置）；在 `FORMULA_FOCUS[id]` 里给它的公式每个子句标上阶段。

`captions.test.ts` 检查：13 × 6 齐全、不点名其它机制（按整词匹配，`CSA2` 不算提到 `CSA`）、结构型机制的说明与看图提示不含被当作已计算的 score / 权重 / 数值、`stageIsEmpty` 与「该阶段所有帧既没有路径也没有高亮节点」一致。目前为空的只有 Route：MHA / MQA / GQA / MLA / SWA / HCA。（CSA2 的 Project 没有路径，但每层的 Main Q 是高亮的，所以不算空。）空阶段仍在阶段列表里（虚线框，标「empty · 空」），面板里显示「Nothing to do here for GQA · 这一步对它是空的」；深链接到空帧照常打开。

### 面板的两层：This step / Go deeper

每个面板从上到下：标题（名称、中文名、保真徽标及一句话解释、一句话直觉）→ 阶段与 token 导航 → 图 + 图例 → **This step · 这一步**（本机制本阶段的说明、看图提示、公式条、当前 Head 对当前 token 的 score / weight 行、三个读取统计）→ **Go deeper · 深入**（全部默认收起）。没有选 Head 时，score / weight 行显示 H0 并说明原因。公式条用的是 `ATTENTION_THEORY` 里已核验的公式原文：本阶段在算的子句点亮，其余变淡。给复核者的说明（「不代表实际 Kernel 排程」「References 不重复计数」等）在 Go deeper 里。

### 播放与快捷键

- 默认按步走：`Step ▸` 前进一个阶段并停下；`◂ Prev`、`⏮ Token` / `Token ⏭`、滑块、读数（`t5 「Attention」 · Score · 28 / 48`）。Step 与 Auto 跳过对屏幕上所有面板都为空的阶段；对比模式共用一个时钟，只要有一个面板在该阶段有事可做就停。
- `Auto · 自动播放` 是显式开关：默认关、页面不会自己启动；1× 时每个阶段 3 秒（0.5× / 2× 可选）；切到后台标签页时暂停；开了「减弱动态效果」时没有进度条动画，时间到了直接切换。
- 快捷键（整个 tab，`resolveShortcut` 的实验室上下文；提示行常驻在播放条里，`?` 打开说明面板）：`←` / `→` 一步，`Shift+←` / `Shift+→` 一个 token，`1`–`6` 当前 token 的第 N 个阶段，`Space` 开关 Auto，`?` 说明。以下情况不处理：按着 Alt / Ctrl / Meta、事件已被处理、目标是 input / select / textarea / 滑块、在 `[role=tablist]`、对话框或弹层里；`Space` 落在按钮、链接、`summary` 上时归那个控件。
- 播放头与 URL（规则是 `playback.ts` 里的纯函数 `labUrlSignature` / `classifyUrlChange` / `writeStillValid`，有单元测试）：播放头是本地状态，拖动即时生效；停止变化 400 ms 后用 `replace` 写一次 `trace` / `frame`（WebKit 限制 history 写入频率）。URL 里**实验室的状态**（`mechanism`、`compare`、`trace`、`frame`、`view`、`head`、`head2` 任何一项，不只是帧号）变了：
  - 是实验室自己的写入到达 → 保留本地播放头。自己的每次写入都在 history entry 的 state 里带一个唯一 token，并记为 pending；到达一次后即作废，所以 Back / Forward 回到自己写过的 entry 也算外部导航。
  - 否则是外部导航（链接、粘贴的 hash、Back / Forward）→ URL 赢：在那次渲染里把播放头移到 URL 的帧、停止 Auto，尚未触发的写回被取消（定时器随 effect 清理；触发前还会再核对一次「排队时的状态」是否仍是当前状态）。
  - 实验室不拥有的参数（`mode`、`from`、`tab`）不参与比较，所以 tab 自己补写 `mode=lab` 不会被当成导航。
  - 「上次见到的状态」是 React state 而不是渲染期间修改的 ref，pending 集合只在提交后修改，所以在 dev server 的 StrictMode 双重渲染下也成立。早先的实现只比较 `trace:frame`：跳到「帧号相同、机制或对比不同」的链接不被视为导航，400 ms 后旧播放头被写回、覆盖了新链接（QA-P0-01）。
- 应用自己生成的实验室链接都带明确的机制和一个非平凡的帧：导览末尾与「Start with plain attention」→ MHA 的 frame 45；演进页档案里的 “Lab ↗” 与故事节拍的 “Lab ↗”（`attentionLabLink`）→ `trace=2&frame=45`；导览第 3 章每种机制的 “Open in the Lab” → `familyLabFrame(id)`（见「进入一族的链接」）；第 3 章回顾 → MHA 对比 GQA 的 frame 45。没有 `mechanism` 的旧链接仍然打开 GQA。

## 演进页的叙事数据

演进页自上而下是：故事线 → 演进图 → 模型档案 → 目录列表（次要视图）→ 术语表。条目里的事实（`architectureModels.ts`）不为展示而改写；给学习者看的文字和判断都放在 `architectureStories.ts` / `evolutionStoryline.ts`，由测试约束。

- **`story`（`MODEL_STORIES[id]`）**：`what` 改了什么、`why` 为什么重要，各 1–2 句大白话中文，先讲正面内容；`caveat` 最多一行。story 只说**它自己的条目**说过的话，只能出现该条目已经写明的数字；不写价格与售前话术，不写行业史式的概括（「成为常规做法」「关键一步」），不写任何排名或先后（「首创 / first / 最早 / 率先」）。提到别的模型只能写成明确的目录关系（「目录里 X 以它为对照基线」「目录里的 X 条目记录的是…」），用目录名或 `mapLabel`，且对方必须是它的上一代、直接下一代或同厂商条目。`headline`（最多 2 个 `TermId`）可覆盖节点徽标。测试：每个模型都有 story；每个数字都能在该条目原文里找到；禁用词表；跨条目引用的关系检查，外加一张已复核的引用清单（新增引用时要更新）。
- **谱系条（档案顶部的 “Lineage · 这条线”）**：由 `lineageOf(id, models)` 计算，不需要额外数据——沿 `predecessorId` 回到根，再沿下一代往前；有多个下一代时主链优先走 `successor`，其次走后续更长的那一支，其余列为 “Also from X” 分支。每一步显示与演进图相同的徽标，非 `successor` 的箭头画虚线并标 variant / new base / refresh。
- **`mapLabel`**：演进图节点上的一行短名（同一厂商内唯一）。
- **`predecessorKind`**：`predecessorId` 是对照基线，不一定是真正的传承。按条目原话填：`successor`（同一条线的下一代，实线）、`variant`（同架构的另一规格或模态）、`new-base`（重新设计的基座，只是拿旧型号对照）、`refresh`（同架构、新权重）；后三种画虚线。缺省 `successor`。
- **差异与 `delta`（`AXIS_DELTAS[id][axis]`）**：八个维度的状态由 `diffAxes` 按**术语集合**计算，不比较 label 文字——label 是自由文本，会把「DSA + IndexShare · inherited」或每一条训练说明都算成变化。规则：本条目未披露 → `undisclosed`；基线未披露而本条目披露 → `no-baseline`（不声称「新增」）；本维度出现了基线**任何维度**都没有的术语 → `new`；否则基线该维度的术语在本条目里完全不再出现 → `changed`（界面写作 “no longer listed · 不再列出”，不等于已证实移除）；其余 → `same`（机制相同，规模数字可能不同）。术语集合会误判时写一条 `delta`：`status`、可选的 `badge`（没有 `TermId` 的变化，如 `IndexShare`、`Vision`）、可选的 `introduced` / `removed`、必填的一句 `note`。`delta` 只在**默认基线**（有上一代就是上一代，否则是经典 Transformer）下生效。对照经典 Transformer 时另有一条固定规则：没有术语的维度，label 与经典基线相同或在 `CLASSIC_SAME_LABELS` 里算 `same`，否则 `changed`；训练维度一律 `no-baseline`。`axisDiff.test.ts` 把每一条上一代连线（17 条）和每个模型对经典基线（30 行）的结果逐维度钉住，新增或修改条目后要重新核对并更新那两张表。
- **节点徽标**：按 Attention > Residual > Embedding > FFN > Decoding > Architecture > Position 的顺序取最多两个（新增术语写 `+TERM`，`delta.badge` 写 `+` 或 `~`）。训练维度不出徽标：只有训练变了的模型显示「仅更新」（`variant` 显示「同架构」）。
- **故事节拍（`STORY_BEATS`）**：`id`、英文 `english` 与中文 `title`、`problem` / `idea` / `tradeoff`（合计 2–3 句）、`terms`（用到这些术语的其他模型浅色高亮）、`exemplarIds`（代表模型，强高亮，按阅读顺序）、`startId`（必须在 `exemplarIds` 里）、可选 `lab`（进入 Attention 实验室的 `mechanism` / `compare`）。文字只能用代表模型条目里已有的数字；它是教学叙事，不是因果证明，界面上有这句标注。
- **「New」标记**：发布距 `CATALOG_VERIFIED_ON` 不超过 90 天。只确定月份的发布画在月中、显示为月份，同月条目共用同一个 x，不暗示先后。
- **通用提示**：`ARCHITECTURE_AXES[].readingHint` 是每个维度的一句通用读法，在档案里每个维度出现一次。辅助函数给每个模型写入的相同句子（`GENERIC_IMPLICATIONS`）不再逐模型显示；`specificImplication()` 只返回模型特有的说明。条目里存的字符串没有改动。

## 证据维护

准入门槛（全部满足才建档）：① 官方组织的 Hugging Face 仓库存在且含权重文件，commit SHA（40 位十六进制）记入 `architectureRevisions.ts`；② 许可证读自仓库（LICENSE 文件或模型卡 metadata）；③ 发布日期来自官方公告，或仓库首次包含权重的提交，只能确定月份时写 `YYYY-MM`；④ 八个维度中至少三个有官方来源（模型卡、config.json、官方论文／博客）。官方存在但不满足④的模型进入 `UNPROFILED_RELEASES`，在列表下方显示一行 “Released · architecture not disclosed”；完全无法核验（例如 gated 仓库读不到文件）的模型不收录。二手报道只用于发现候选，任何数字都不得抄入目录。

1. 添加官方权重仓库、精确模型版本与许可证名称。`license: other` 必须打开官方 LICENSE；不能按同族上一代猜测。官方开放权重不代表所有许可证都是 MIT / Apache。厂商不手写：条目只填 `family`，厂商由 `architectureVendors.ts` 的 `FAMILIES` → `VENDORS` 派生；新 family 或新官方 HF 组织先在那里登记（测试会核对仓库组织属于该厂商）。
2. 运行 `node scripts/architecture-revisions.mjs --commits <org/repo>…`（列出某个组织的新仓库：`--org <org> --since YYYY-MM-DD`；可选 `HF_TOKEN`，不会打印；huggingface.co 不可达时可加 `--endpoint https://hf-mirror.com`，仅用于读取核验并须记录）。记录 commit SHA 与权重文件数，然后在固定 revision 上阅读 `https://huggingface.co/<repo>/raw/<sha>/README.md`、`config.json` 与 LICENSE。**创建时间、修改时间都不是发布日期**。模型卡与配置链接固定到本次核验 revision，权重入口保留官方仓库主页。
3. 为八个维度分别填写 `ArchitectureChange`，每个已披露维度必须有 `sourceIds`；缺失项使用 `disclosed: false`，显示未披露。不得从同族名称推断专家数、Layer layout、Optimizer 或解码实现。
4. `backboneB`、`activeB`、`prefillActiveB`、`decodeActiveB`、`lookupB`、`predictionHeadB` 分列。未知用 `null`／省略。GLM-5.2 / 5.3 的 checkpoint 总量与 backbone/active 拆分不清楚，所以不把旧 40B 推断当成已披露数字。
5. 每条 `BenchmarkEvidence` 保留 metric、value、unit、baseline、kind、conditions、sourceId 和 locator。单卡最多三项。用条件文字记录 Benchmark version、harness、context、reasoning effort、precision、hardware 等已披露信息；缺少的条件说明未披露。
6. 只在官方模块消融能支持因果归因时使用 `kind: ablation`。整模型、Runtime 与架构测量分别展示。不同 harness 和 thinking 模式的得分不能合并排名。
7. 新条目写在当次核验批次的 `makeAuthoring('<YYYY-MM-DD>')` 块内（`source` / `fresh` 自动带上该日期）；**不要**改动未重读条目的 `verifiedOn` 或 revision。更新 `CATALOG_VERSION` / `CATALOG_VERIFIED_ON` 为最近一次核验日期，并运行资料一致性测试。
8. 同架构的后续 checkpoint：结构与数字完全相同、同批发布的规格（如 V4 Pro / Flash）合并为一个 profile 的 `variants`；有独立仓库、独立发布日期和独立评测的更新版（如 GLM-5.3、DeepSeek-V4.1-Flash-1017）单独建档，`predecessorId` 指向原条目，并在摘要中写明 “same architecture”，不把两者的评测混用。模型卡未列出的参数量保持 `null`，不从前代条目继承。
9. `src/data/models.ts`（`/inference` 计算器）中的模型要出现在目录里，必须在 `LEGACY` 中有显式条目；缺失时该模型被排除（`LEGACY_UNMAPPED`），测试会失败，而不是生成 `huggingface.co/undefined` 或猜测 family。
10. **机制名称只写来源说的话。** 维度的 `label` 以厂商对该模型的原话开头（如 “DFlash attention”、`indexed_attention`、“Gated Attention”）。如果目录里的术语（CSA、HCA、CSA2、MLA、GQA…）不是厂商对**这个模型**的用语，而是我们依据 config 字段、头数或与前代的一致性做出的归类，就用 `classify(change(...), 'term')` 标出，并在 `explanation` 里用一句话写明「…是本目录的分类」及依据（哪些 config 字段、与哪个仓库的哪个 revision 相同、前代来源的原话）；依赖前代时必须把前代的模型卡与 config（固定到已记录的 revision）列入 `sources` 并在该维度引用。无法这样说明依据的机制不写入 `mechanisms` / `terms`。界面会在这类术语后显示 “classified”；测试核对披露语句、引用与已复核的归类清单。
11. 新模型使用的 Attention 变体若不在 13 个 `MechanismId` 之内，只新增普通 `TermId`；`MechanismId` 与 Attention 实验室内核及其测试耦合，不随目录扩展。同步刷新 `src/data/attention.ts` 中 `ATTENTION_EVOLUTION` 的「代表模型」列。

2026-12-07 核验中官方资料与二手线索不一致之处：Kimi K3.1 Pro 与 MiniMax M3.1 Flash 的规模与前代相同，但都不是单纯刷新——前者把 24 个 Gated MLA 层换成 Gated DSA，后者把最前面三层改为稀疏注意力并以 DSpark 取代 MTP；DeepSeek-V4-Flash-Vision-Exp 的 API 公告为 2026-08-21，开放权重为 2026-08-31；Mistral Large 4 的开放权重公告为 2026-10-29；Qwen4-35B-A3B 的模型卡直接列出 20B n-gram embedding 与 2B MTP，目录按该口径分列，不记录任何“总量”。DeepSeek-V4.1-Flash-1017 的 config.json 与 V4.1-Flash 逐字节相同，属于同架构更新。

资料修正示例：V4 初次开放发布为 2026-04-24；V3.2-Exp 与正式 V3.2 不混用；Kimi K3 的发布与完整权重开放有不同日期；GLM-5.3 使用 GLM-5.2 base，提升来自 post-training；GLM-5.3-Flash 是另一个新基座。Mistral Medium 3.5 使用官方 model-version date，另说明 Vibe 文章日期。仅能确认月份时保留月份。

官方入口与逐项出处在模型卡中；扩展时优先查看固定 revision 的 README / config / LICENSE，不使用二手汇总覆盖官方事实。

## Trace v2 数值约定与教学边界

统一使用 8 个固定、4-dimensional 输入，4 Q Heads。主场景计算一个层；增长图按 4 个同类层估算，CSA2 为 4 层共享结构。前 5 个 token 为 Prefill，后 3 个逐 token Decode。逐行播放 Prefill 只是观察可并行的 causal rows，不声称 Runtime 必须串行处理。

六阶段：`Project → Prepare Memory → Route / Decay → Score / Predict → Aggregate / Write → Output`。Project 产生所有当前 Q/K/V；普通 Attention 在 Prepare Memory 接入当前 K/V，然后才能读。Recurrent State 在 Write 更新后才 Query Readout。最终输出不含 Residual、FFN、LM Head。

投影采用列向量约定，`y = W x`，矩阵 `[output, input]`。`engine.ts` 的 `INPUTS` / `fixtureMatrix` 固定且公开，Q、K、V 使用不同 seed；完整系数在 Equations 面板可查看。MHA 不做通用 L2 normalization，不使用 Q=K，不让各 Head 退化为相同 Attention Weights。每个 Head 输出 4 维，Concat 16 维，经 4×16 Wᴼ 得到 4 维 Attention Output；这是扩张的教学投影，不是模型规格。

| 机制 | 已实现过程与具体简化 |
| --- | --- |
| MHA / MQA / GQA | 4 / 1 / 2 KV Heads；`g=floor(h×Hkv/4)`；各自投影、因果 Softmax、Weighted V，所有 Heads 进入 Concat / Wᴼ。共享存储不共享权重。 |
| MLA | 2D latent + 2D RoPE Key；内容 Query 4D、位置 Query 2D；吸收路径用于主计算，显式重建 K/V 作为独立等价基准。重建张量不进入持久缓存。 |
| DSA | 2 个独立 Indexer Heads，固定权重 `[1,.7]` 汇总 ReLU → Top-2 token；所有 Main Heads 共享选择，分别执行 MLA。省略 learned routing、Hadamard、量化。 |
| QSA | 4 个 Indexer Heads；micro-block=4，Indexer K 先 AvgPool → RMSNorm → block-start RoPE；Top-1 完整因果块 + incomplete tail。主缓存仍是原始 GQA token KV。省略主分支 gates / norm / RoPE。 |
| MSA | block=2，每 GQA Group 一个 Indexer Q；块内 token score 取 max；Top-2 预算强制纳入当前 Local Block（包括完整块边界）。组内共享选择。 |
| SWA | Window=3；当前 KV 写入、窗口内读取、窗口外淘汰保持一致。 |
| CSA | Shared KV MQA（同一 entry 作 K 和 V）；ratio=2，当前块与前一块双分支逐 channel 加权压缩；独立压缩 Indexer，共享 Top-1 历史摘要 + Window=3。摘要与窗口允许覆盖重叠。 |
| HCA | Shared KV MQA；ratio=4、无重叠加权压缩；所有合格历史摘要 + Window=3。CSA/HCA 均使用 RMSNorm、Partial RoPE、inverse output RoPE、Attention Sink、Grouped Output Projection；固定小规模系数，不是 checkpoint 复现。 |
| GDN / KDA | 每 Head 独立 4×4 State，独立 q/k 投影并归一化；GDN scalar α=.8，KDA key-channel α=[1,.6,.9,.4]，β=.7。复用既有更新内核，省略 learned gates、短卷积、Output Norm / Gate。 |
| CED / CSA2 | 独立结构轨迹，Full → Reindex → Reuse → Reuse 为静态层模式；最后 Encoder states 生成 Decoder Global KV；Reindex 在共享候选池内重新索引，Reuse 引用最新 Top-K；每层仍生成 Main Q / SWA KV。没有虚构输出向量或 Attention Weights。 |

GDN/KDA 使用转置后的 `S[value][key]` 约定：

```text
Sbar = Sprev diag(alpha)
prediction = Sbar k
residual = v - prediction
S = Sbar + beta * outer(residual, k)
Head Output = S q
y = Wᴼ Concat(all Head Outputs)
```

普通 Softmax 权重和为 1；CSA/HCA 的 entry weights 加 sink weight 为 1（sink Value=0）。压缩来源覆盖图按平均 channel 权重回溯，不是 token-level Attention Weights。主读取量按 Head、KV Group 去重与总计算范围分开；Indexer 候选数不是主 Attention FLOPs。

逐机制章节、问题修正与算例见 [Attention theory audit](attention-theory-audit.md)。`/kda` 推导入口保留。SSM 不套用 KDA 方程。

## 缓存记账

`stageStorage` / `stageMemory` 是本阶段的实际对象快照。Project 显示之前的存储；Prepare 后显示已接入的新 KV；Recurrent State 在 Decay / Write 显示对应矩阵；CSA2 的新 Top-K / Candidate Pool 在 Route 才产生。多个引用按对象 ID 去重，不增加副本。

| 机制 | 单层教学账本（除 CSA2 外） |
| --- | --- |
| MHA / MQA / GQA | `L × 2 × Hkv × d` KV 元素 |
| MLA | `L × (latent2 + RoPE2)` |
| DSA | MLA + `L × index_dim2` |
| QSA | GQA KV + 已完成 micro-block Indexer K + 未完成 tail Indexer K |
| MSA | GQA KV + 每 token Indexer K；Block Max 不代表只缓存块均值 |
| SWA | `min(L,W) × 2 × Hkv × d` |
| CSA / HCA | 已完成 Shared KV 摘要 + Window Shared KV；另计压缩输入工作缓冲，CSA 保留前一完整块以支持重叠，并另计 Summary Indexer K |
| GDN / KDA | `heads × d × d` 的固定 State，自初始帧即分配 |
| CSA2 | 一份 Global KV、一份 Indexer K、候选池、Full/Reindex Top-K IDs，以及每层独立的 SWA KV；共享引用去重 |

主场景中的本层对象值与元素数一一对应；增长图使用等价的紧凑 storage regions，避免分配百万 token 对象，测试逐 token 验证两者一致。多层与并发另乘 layers / batch，CSA2 只对层内独有状态乘层数。

KV / Indexer / compression working inputs 按 FP16、State FP32、IDs int32。CSA2 用 ratio=1、KV dim=4、Top-2 / pool≤4 的结构预算，不复现 FP4、890 B/token 或 bounded replay。排除模型权重、卷积状态、临时激活、allocator 与未实现的 Kernel workspace。纯 Recurrent 层的恒定状态不等于整个 Hybrid 模型的请求内存恒定。

Lookup memory 为独立权重估算 `parameters × assumed_bits / 8`，不随请求数或长度增长。51B / 196B 是目录中的表参数；精度为用户假设。图表使用 KiB / MiB / GiB。

## 验证与发布

```bash
npm run typecheck
npx vitest run src/data src/lib/evolution src/lib/architectureUrl.test.ts src/components/architecture src/lib/attention
npm test
npm run build
```

浏览器回归分成三个脚本：

- **演进页**：`scripts/evolution-repro.mjs`（Node Playwright，仓库已固定 1.52，只跑 Chromium）。

  ```bash
  # 先运行 npm run dev；默认 http://localhost:5173，也可传入地址或设 EVOLUTION_BASE
  node scripts/evolution-repro.mjs [baseUrl] [--shots <截图目录>]
  ```

  覆盖：默认演进图（30 个节点、17 条连线、标签不重叠不截断、文字 ≥12px）、选中节点 → 底部提示行与档案（段落顺序、状态徽标、折叠的「N axes unchanged」、默认收起的 Evidence & sources、Baseline 切换）、谱系条（链的顺序与徽标、分支、当前项 `aria-current`、点击切换模型且保留视图与节拍、无谱系的提示）、键盘导航（方向键 / Home / End / Enter / Space / Esc 与 roving tabindex）、故事节拍高亮与 Prev / Next、旧链接（`model=`、`models=a,b`）与未知 id、列表视图的搜索与写入 URL 的 vendor / feature 筛选、0 结果、按厂商分组、对比托盘 → 面板 → Esc / Back 关闭、只看差异、Term 弹层（打开 / Esc / 焦点归还 / 对话框内）、机制标签进入导览第 3 章对应的一族（`lesson=3&step=N&m=<id>&from=<模型>`，不带 `model` / `mechanism`）、族的步骤给出回到该模型的链接、Back 回到原来的列表状态，档案里的 “Lab ↗” 进入实验室（带 `mechanism` + `from`），故事节拍的 Explain / Lab 两个链接，以及 tab 往返恢复 `evo` / `beat`、900px 下图在自己的盒子里横向滚动且泳道表头吸附、390×844 两个视图无横向溢出（紧凑圆点图、触控目标 ≥40px、托盘在底部 tab 栏之上、对比面板按维度堆叠、Term 底部抽屉），以及 `reducedMotion: 'reduce'` 下整套桌面流程重跑一遍。脚本里的断言都轮询等待：URL 状态由 React Router 放在 transition 里提交，DOM 会比点击晚几帧。
- **Attention 导览与 Guide | Lab 路由**：`scripts/attention-guide-repro.mjs`（Node Playwright，只跑 Chromium）。

  ```bash
  # 先运行 npm run dev；默认 http://localhost:5173，也可传入地址或设 ATTENTION_BASE
  node scripts/attention-guide-repro.mjs [baseUrl] [--shots <截图目录>]
  ```

  脚本通过 Vite 的 SSR loader 直接加载应用自己的纯模块（`lesson.ts`、`cacheCost.ts`、`lessonVariants.ts`、`familyStats.ts`、`familyModels.ts`、`families.ts` 与文案数据），屏幕上的每个数字都与它们比较（脚本里没有第二份算法）。覆盖：
  - 第 1 章：`tab=attention` 与旧书签 `trace=2&frame=0` 进入导览；七步分别经步骤条、Next / Prev、← / → 到达，标题、进度、实验室阶段、公式条点亮的项、焦点与播报；每一步的图与 Try it（投影逐行、先猜再看、点分数看算式、掩码三角与前后挪动、缩放开关、逐 token 贡献、四个 Head 与 Concat / Wᴼ）；换提问词后各步重算；刷新与分享链接恢复 `step` / `q` / `h`，非法值被夹住；← / → 不抢页面 tab 条、滑块、select、文本框和 Concept 弹层的方向键；tab 往返恢复课程步骤。
  - 章节：章节切换（三章、当前章标记、换章保留提问词）；第 2、3 章每一步经步骤条到达（标题、进度、带章号的播报、实验室一行、恰好一个 Try it、token 选择器只在用到提问词的步骤出现）；Next / Prev 与 → / ← 走完三章并跨过两处章界（末步 Next 禁用）。
  - 第 2 章：每一步的数字与 `cacheCost.ts` 一致——当前 token 需要的 K / V、不缓存与缓存两种模式下每一格的状态与合计、更长序列的表、Prefill / Decode 分界的每个位置（`n` 写入 URL）、示例配置下三组「上下文 × 并发」的大小与表里每一格、成本式每一项指向的族及其链接；滑块自己处理方向键。
  - 第 3 章：概览的基线权重、六张族卡片的链接、13 行存储表在三种排序下与 `familyStats` 逐行一致；共用 K/V 的三种组数、窗口大小 1–6（「它」在 W < 5 时读不到「小猫」）、Top-k 1–6 与三种机制的挑选粒度，全部与 `lessonVariants.ts` 逐数一致；latent / 摘要（CSA、HCA、CSA2）/ 状态（GDN、KDA，含 α 与更新式原文）的结构读数；每一族的 Same / Changes / Saves / Costs、每种机制的一句话、Term 弹层、Lab 链接、「哪些模型在用」（含 classified 标记）与本族存储表；换提问词后各族重算；回顾与三个出口。
  - QA 第 1 轮新增：从带节拍、对比选择、列表视图的演进页进入讲解再点 “Back to <模型>”，回到逐字相同的 URL（档案链接、列表行、节拍链接各一遍，另测地图视图；在族的步骤上刷新、在课程里换步换章之后仍然成立）；四处步进按钮用键盘走到两端，焦点始终在按钮上、不在 `<body>`，课程步骤不变；窗口与 Top-k 滑块在连按、长按、并发按键下每一次都生效；变淡的公式符号、“—” 格、prefill 标签的对比度 ≥ 4.5:1；手机上族的图里没有被截断的行 / 列标签，行标签不压到第一个格子下面。
  - 链接：刷新与分享链接恢复章 / 步 / `q` / `m` / `n`，别的族的机制、越界的数字被改写掉，`lesson` 胜过残留的实验室 `mechanism`；演进页列表行的机制标签 → 族的步骤 → “Back to <模型>” → 档案的往返，档案里同时有 Explain 与 Lab 两种链接，五个故事节拍的 Explain 落在各自的族上，速查表 13 行的 Explain；每一个「哪些模型在用」链接都打开那个模型的档案；13 个 “Open in the Lab” 逐个落在正确的机制、`familyLabFrame` 那一帧，且该阶段非空（This step 没有 empty 标记、图里有路径）。
  - 导览模式下（三章都走完之后）没有 `canvas`、不请求实验室与 three.js；模式切换 push 一条历史、实验室写回 `frame` 和刷新后仍在实验室、Back 回到原步骤；所有旧链接与本文档里的 Attention 链接仍打开实验室且状态不变；课程末尾的 Open in the Lab、机制速查表的 Open lab、档案里的 Lab ↗ 与故事节拍的 Lab ↗ 都进入实验室。
  - 手机：390×844 下第 1 章每一步，390×844 与 360×740 下第 2、3 章每一步及其 Try it 之后的状态——无横向溢出、文字 ≥12px、触控目标 ≥40px、步骤内没有宽过屏幕的元素、存储表不横向滚动。横向溢出按布局视口（`clientWidth`）量：手机模拟下 `innerWidth` 会随内容变宽，只比 `scrollWidth - innerWidth` 会漏报（三个脚本的 `overflow()` 都已改成两者取大）。
  - `reducedMotion: 'reduce'` 下整套桌面流程重跑，三章的每一步都没有任何元素带 transition / animation，页面不会自己前进。
- **Attention 实验室**：`scripts/attention-lab-repro.mjs`（Node Playwright，仅 Chromium）。

  ```bash
  # 默认 http://localhost:5173，也可传入地址或设 ATTENTION_BASE；dev server 和生产构建的 vite preview 都要跑
  node scripts/attention-lab-repro.mjs [baseUrl] [--shots <截图目录>]
  ```

  期望的路径数、空阶段、步进顺序和「是否点名了别的机制」都来自应用自己的纯模块（Vite SSR loader 加载）。覆盖：默认 2D、没有 `canvas`、不请求 three.js；机制列表的顺序与分组、Start with MHA；旧五阶段链接的迁移、`head` / `head2`、Inspector 显示所选对象、点方块 / token 列 / 图例色块；Back / Forward 与页内 hash 跳转（含带着未写回的播放头跳到旧链接——dev 的 StrictMode 下同样断言）；导航与未写回的播放头赛跑（QA-P0-01：帧号相同而对比 / 机制 / Head 不同的链接、Back / Forward、Auto 播放中来了链接，分别在 0 / 500 / 1200 ms 后断言 URL 与播放头；以及自己的写入不被误判——Auto 跨过自己的写回继续播放）；token 表头与按钮条不出现省略号截断（390、360、对比面板）；360×740 下的溢出、字号与触控目标；13 种机制 × 6 个阶段的节点数、路径数、参与的 Head、本机制的说明、空阶段标记；图上文字互不重叠且不出框（真实字体下的 DOM 盒）；按步走与跳过空阶段、深链接到空帧；Auto（1× 每阶段 ≥3 秒、跳过空阶段、暂停稳定、末尾重播、手动步进即停）；对比模式的共享时钟与逐面板焦点；快捷键及其守卫；400 ms 写回与 20 次连续 seek（history 长度不变）；`view=3d`（一个 canvas、此时才请求 three.js、`touch-action: pan-y`、离开后 WebGL context 全部释放）；WebGL 失败回退到 2D 并提示；390×844 下 13 种机制无横向溢出、文字 ≥12px（含 SVG）、触控目标 ≥40px、Go deeper 全部展开后仍不溢出、从图上开始的触摸拖动能滚动页面；`reducedMotion: 'reduce'` 下图照常有连线、页面不会自己前进、没有 transition / animation、Auto 仍可用、选 3D 得到静态场景。
  原先的 `scripts/architecture-repro.py`（Python Playwright，Chromium + WebKit）已删除：它断言的是「默认一个 canvas」的旧行为，现在由上面的脚本取代。WebKit 不再由脚本覆盖（Guide 的脚本同样只跑 Chromium）。

发布沿用现有 `scripts/deploy.sh --web` 的 build → upload → 原子目录切换流程；无需后端迁移。脚本保留最近两个 `/var/www/llms-study.bak-*`，可按现有部署手册选择已验证备份回滚。发布内容以 Git commit 为准，使用独立 checkout 构建；工作区已有 Agent RL / Paper 等未提交改动保留。

### 原始目录版本验收记录（2026-09-12）

- 官方权重仓库：23 / 23 可读取官方 metadata，均存在 safetensors 权重文件，revision 已记录。
- 新增资料／数值测试：70 项；含既有模型、KDA 与 simulator 的相关回归共 128 项通过。
- 完整前端测试：104 个文件、1,758 项通过。既有 Paper 测试会打印预期的网络中止日志，测试状态通过。
- Chromium / WebKit 均实际创建 3D WebGL 场景；22 profiles、13 mechanisms、桌面与 390px 交互通过。
- 每个浏览器的离开页面检查均为 4 个 context 创建 / 4 个释放，0 页面错误；reduced motion 和显式 WebGL 失败回退通过。
- 类型检查及生产构建通过。实验室与 renderer 独立 lazy chunks；Three.js renderer 的 gzip 产物约 142 KiB。构建仍有现有大 chunk 提示，未提高阈值掩盖提示。

### 目录更新验收记录（2026-12-07）

- 新增 8 个 profile：DeepSeek-V4.1-Flash-1017、DeepSeek-V4-Flash-Vision-Exp、Qwen4-35B-A3B、Qwen3.8-27B、MiniMax M3.1 Flash、Kimi K3.1 Pro、Mistral Large 4、Nemotron 3.5 Super VL。8 / 8 仓库可匿名读取 metadata、README、config.json，均含 safetensors 权重，revision 已记录。
- 未收录：Meta Muse Spark Open（`meta-models/Muse-Spark-Open-816B-A42B`，gated: manual，匿名读取 README / config / LICENSE 返回 401）。`zai-org` 没有晚于 GLM-5.3 的文本模型；`google` 没有晚于 Gemma 4 12B 的通用文本模型（medgemma-2 为 gated 的医疗变体）。
- `UNPROFILED_RELEASES` 当前为空：本批候选中没有 “官方存在但不足三个维度” 的模型。
- Attention 维度的命名复核（QA 第 1 轮后）：厂商原话——MiniMax M3.1 Flash（MSA）、Qwen4-35B-A3B（Gated DeltaNet / Qwen Sparse Attention）、Kimi K3.1 Pro（KDA / Gated DSA）、Mistral Large 4 的 DSA 与 YOCO（技术报告 §1、§3.2.2、§3.2.3）、两个 DeepSeek 条目的 sliding window。本目录的分类（界面标注 classified，说明中写明依据）——DeepSeek-V4.1-Flash-1017 的 CSA2 与 CED（config.json 与 V4.1-Flash@dba1be0a 逐字节相同，前代模型卡命名）、DeepSeek-V4-Flash-Vision-Exp 的 CSA / HCA（官方称 “DFlash attention”；Attention 字段与 V4-Flash@60d8d707 逐项相同，前代模型卡命名）、Mistral Large 4 的 MLA（报告只在初始设计中称 “Ragged MLA”；发布的 config 保留 kv_lora_rank 与 kv_a_proj_with_mqa / kv_b_proj）、Qwen3.8-27B 与 Nemotron 3.5 Super VL 的 GQA（按 Q / KV 头数归类）。
- 2026-09-12 的 22 个 profile 未重读；重构前后由 `architectureModels.characterization.test.ts` 逐字段固定（厂商展示名除外，已统一为每个厂商一个名称）。

### 导览第 2、3 章验收记录（2026-12-08）

- `npm run typecheck`、`npm run build` 通过；`npm test` 155 个文件 / 3,210 项通过（QA 第 1 轮修复之后）。新增：`families.test.ts`（13 种机制各属一族、与 `CAPTION_FAMILY` / 工具栏分组 / 故事节拍一致、Lab 帧非空）、`cacheCost.test.ts`（计数的暴力 oracle、与 `memoryLedger` 一致、前缀不变性）、`lessonVariants.test.ts`（三种重算对独立 oracle、块布局与引擎的候选块 / 存储区一致）、`familyStats.test.ts`（等于引擎的账本与轨迹、钉住的 13 行、排序）、`familyModels.test.ts`、`lessonChapters.test.ts`（文案约束），并扩充 `lessonSteps.test.ts`（多章）、`routeState.test.ts` / `architectureUrl.test.ts`（`m` / `n`）、`AttentionTab.test.ts`（跨章导航的 DOM 测试）。原先钉在「第 2 章 coming soon」占位上的断言（第 7 步 Next 禁用、`nextStatus`、第 2 章回落到第 1 章）改为新的行为；引擎、理论文本、实验室说明未改。
- `scripts/attention-guide-repro.mjs` 68 / 68（原 35 步；QA 第 1 轮后新增 8 步）、`scripts/evolution-repro.mjs` 30 / 30、`scripts/attention-lab-repro.mjs` 21 / 21，在 dev server（StrictMode）和生产构建的 `vite preview` 上各跑一遍。
- QA 第 1 轮（0 P0 / 5 P1 / 20 P2，数值全部核对无误）后修复：Back 链接保留演进页状态（新参数 `back`）；步进按钮到头不丢焦点；手机上 MQA 行标签写成 `H0–H3`；稀疏一族的文案与表（底座行 + 分解说明）；Decode 的读写顺序；滑块连按不漏值；播报统一带章号；三处对比度；概览先放六族卡片、13 行表可收起；示例配置改为 40 × 64 × 64；以及报告里给了建议措辞的文案修正（因果掩码的适用范围、索引器仍要给全部历史打分、HCA 读的是当前块之前的摘要、CSA 的重叠、成本式各项对应的族）。未做的 P2：360px 下第 2 章第 2 步 token 按钮宽 39.66px（P2-4）、选中状态主要靠颜色与表格缺 `aria-sort`（P2-5）、「哪些模型在用」不含文案引用的模型也没有 “+N more”（P2-16）、按读取量排序时 GDN / KDA 排在最后（P2-17）、图里不标出 CSA 实际挑中的那条摘要（要另一组数，课程不算）、手机上按机制折叠 “In this family”。
- 产物：`AttentionTab` chunk 57.1 → 65.3 kB（gzip 17.8 → 21.0 kB）、CSS 25.0 → 28.0 kB；第 2 章 `lessonFigures2` 27.2 kB（gzip 9.2）+ CSS 5.3 kB，第 3 章 `lessonFigures3` 55.0 kB（gzip 18.2）+ CSS 9.4 kB，都只在进入该章时请求；引擎拆成与实验室共用的 `engine` chunk 20.6 kB（gzip 9.2），实验室 chunk 因此 126.6 → 105.8 kB。three.js 仍只在 `view=3d` 时请求。
- 已知缺口：第 1 章在 360px 宽度下，第 3、7 步的 token 按钮宽 38 / 36px（高 60px）；脚本对第 1 章只审 390px，这是上线时就有的情况，本次未改。

### 实验室可读性改版验收记录（2026-12-07）

- `npm run typecheck`、`npm run build` 通过；`npm test` 149 个文件 / 3,094 项通过。新增：`layout2d.test.ts`（13 种机制 × 48 帧 × 358 / 560 / 1100px × 三种 Head 焦点：不出界、不重叠、边的端点落在节点上、非回写边不向上、标签估算宽度不超框、竖线零相交、权重编码单调；另在 300–352px 复查）、`captions.test.ts`、`playback.test.ts`、`formulaFocus.test.ts`，以及 `shortcuts.test.ts` 的实验室键位。引擎与理论文本未改，`engine.test.ts` / `sceneGraph.test.ts` 原有断言不变。
- `scripts/attention-lab-repro.mjs` 21 / 21（QA 第 1 轮后新增 3 步）、`scripts/attention-guide-repro.mjs` 35 / 35、`scripts/evolution-repro.mjs` 30 / 30，在 dev server（StrictMode）和生产构建的 `vite preview` 上各跑一遍。
- 产物：实验室 chunk 126.5 kB（gzip 46.3 kB）+ CSS 26.6 kB；three.js 所在的 `TraceScene` chunk 562.2 kB（gzip 141.3 kB）只在 `view=3d` 时请求，默认不请求（脚本断言）。

### Attention Trace v2 验收（2026-09-13）

详见 [逐机制核验与验收记录](attention-theory-audit.md)。生产构建来自仅包含本次 Attention 修正的独立 checkout。当时的浏览器脚本（`scripts/architecture-repro.py`）已由 `scripts/attention-lab-repro.mjs` 取代；核验生产页面：`node scripts/attention-lab-repro.mjs https://llm-pro.cn`。

连续拖动／快速单步先更新本地画面，停止变化 400 ms 后合并保存 frame 到 URL；机制、视图与 Head 切换同时保存当前位置。这样避免 WebKit 的 history 写入频率限制。浏览器验收包含 20 次连续快速 seek、最终 URL 和刷新恢复。
