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
- Attention 实验室（默认状态）：`/#/architecture?tab=attention&mode=lab`
- Head Sharing / Latent KV：`/#/architecture?tab=attention&mechanism=gqa&compare=mla&trace=2&frame=45`
- Recurrent State：`/#/architecture?tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46`
- Cross-layer sharing：`/#/architecture?tab=attention&mechanism=csa2&trace=2&frame=44`
- 3D 场景（可选，按需加载 three.js）：追加 `&view=3d`；`&view=2d` 仍被接受，等同于默认的 2D 图解
- 从模型卡进入机制：`/#/architecture?tab=attention&mechanism=csa2&from=deepseek-v41-flash`

`tab`、演进页的 `model` / `models` / `evo` / `cmp` / `beat` / `vendor` / `feature`，以及 Attention 页的 `mode`、导览的 `lesson` / `step` / `q` / `h`、实验室的 `mechanism`、`compare`、`trace`、`frame`、`head`、`head2`、`view` 和 `from` 写入 hash 路由的 query，刷新和复制链接可恢复。Attention 页显示导览还是实验室，见下文「Attention 页：Guide | Lab」。每个 tab 只拥有自己的参数（`src/lib/architectureUrl.ts` 的 `TAB_PARAMS`）；切换 tab 时丢弃目标 tab 不拥有的参数，并从页面内的 per-tab 记忆恢复该 tab 上一次的状态（包括演进页的视图与故事节拍）。机制链接带 `from=<modelId>`（仅表示来源），不把 `model` 带进 Attention tab。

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
| `src/lib/architectureUrl.ts` | 各 tab 拥有的 query 参数（`TAB_PARAMS`）与切换 tab 时的参数裁剪 / 恢复（`paramsForTab`） |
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
| `src/lib/attention/lessonSteps.ts` · `shortcuts.ts` | 导览的步骤模型（`LESSON_CHAPTERS`、`clampLessonState`、`nextLessonStep`、URL 读写）；快捷键的判定（`resolveShortcut`：导览的 ← / →，以及带 `mode: 'lab'` 上下文的实验室键位） |
| `src/data/attentionLesson.ts` | 导览的全部文案（英文标题 + 中文说明）；首次出现的基础概念标记为 `Concept` |
| `src/components/architecture/attention/*` | `AttentionTab`（Guide \| Lab 开关，实验室仍按需加载）、`GuidedLesson`、`lessonFigures`（七步的图与 Try it）、`LessonFormula`（公式条）、`attention.css`（前缀 `arch-attn-`） |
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
| `…/lab/GrowthChart.tsx` | State growth：自带控件与状态，可单独嵌入（后续的课程章节会复用） |
| `…/lab/Scene3D.tsx` · `src/components/architecture/TraceScene.tsx` | 可选的 3D 场景（`view=3d`）：three.js、OrbitControls、raycast 选择和资源释放；`animate={false}` 时为静态画面 |
| `src/data/attention.ts` | 13 种机制的速查表与实验室入口 |

数值内核不依赖 React 或 Three.js。`AttentionTrace v2 → AttentionStep → HeadTrace / MergeTrace / IndexTrace / stageStorage` 记录所有 Heads、输出合并、选择归属与逐阶段存储快照。`buildSceneFrame` 生成语义节点与本阶段允许的边；2D 图解、3D 场景、Inspector、Weights 与账本读取同一轨迹。普通机制只显示一个实际计算层；CED / CSA2 使用独立的跨层结构轨迹，不借用 MLA 输出。全 Heads 总览为默认，焦点不会隐藏其他 Heads 的计算。

所有面板使用共享阶段时钟。节点 ID 含存储对象与所属 Head / Group，点击其他缓存行能读取该行真实张量。3D 场景里粒子沿可见连线的同一条 QuadraticBezierCurve 运动，合并路径按 Head Output → Concat → Wᴼ 的依赖顺序运动；暂停冻结运动，回放不累计数值误差。动画速度不是吞吐量。

Three.js 只在读者选择 3D 场景（`view=3d`）时加载，默认不请求。每次更新释放旧 geometry、material；卸载清理 RAF、ResizeObserver、DOM listeners、OrbitControls、WebGLRenderer 与 context。浏览器后台暂停 Auto。开了「减弱动态效果」的读者也可以选 3D，得到静态画面（没有粒子、没有相机阻尼）；WebGL 初始化失败或 context lost 时回到 2D 图解并给出一行提示。3D 的标签为屏幕空间 DOM（保持 10px，放大会互相遮挡；可读的图是 2D 图解），canvas 为 `touch-action: pan-y`，纵向拖动滚动页面。

旧 `ModelSpec` / `KVSpec` API 保持兼容。目录用 `legacyModelId` 引用旧条目；V4.1、Qwen3.8 等复杂架构不会自动进入旧显存计算器。修正原始 Llama 3 的 8K context 和 DeepSeek V3 的权重许可证，不改变旧计算器公式。

## Attention 页：Guide | Lab

Attention 页有两种体验，顶部的 **Guide · 导览 | Lab · 实验室** 开关切换：

- **Guide**（默认）：面向学习者的分步课。第 1 章 “How one head computes attention · 一个 Head 怎么算” 共七步：① Tokens become vectors ② Three roles: Q, K, V ③ Score = Q · K ④ Causal mask ⑤ ÷√d, then softmax → weights ⑥ Weighted sum of V → output ⑦ Four heads, then Concat → Wᴼ。每一步是同样的四块：图（由课程数值生成）、一段中文说明、公式条（整条 `Attention(Q,K,V) = softmax(QKᵀ/√d + mask) · V`，本步的项点亮、其余变淡，外加本步的张量形状与真实模型的尺度）、一个 “Try it · 试一试”。每一步标出它对应实验室的哪个阶段。不自动播放；不使用 WebGL、KaTeX 或 framer-motion；Reduce Motion 下所有状态变化都是即时的。
- **Lab**：Trace v2 实验室，13 种机制的同一套计算。导览模式下不请求实验室的 chunk；three.js 只在实验室里选择 3D 场景时才请求。详见下文「实验室：2D 图解、说明、播放」。

### 路由（`src/lib/attention/routeState.ts`）

`resolveAttentionRoute(params)` 按顺序判断：

| 顺序 | 条件 | 结果 |
| --- | --- | --- |
| 1 | `mode=guide` 或 `mode=lab` | 按 `mode` |
| 2 | 有 `lesson` | Guide |
| 3 | 有 `mechanism` / `compare` / `head` / `head2` / `view` 之一，或 `frame` 按实验室的读法大于 0（Trace v2 为 1–47；不带 `trace=2` 的旧链接为 1–39） | Lab |
| 4 | 其余 | Guide |

所以 `?tab=attention` 和 `?tab=attention&trace=2&frame=0`（实验室为自己的默认状态写回的 URL，旧书签）进入导览；Guide 出现之前的所有深链接仍然打开实验室并保持原状态，包括本文档「本地验收」里的每一条、演进页的机制标签与故事节拍链接（`mechanism=X&from=…`）、`trace=2&frame=17`、不带 `trace` 的旧链接、`view=2d`、`head=`。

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

- **实验室里的 URL 总带 `mode=lab`。** 实验室挂载约 400 ms 后会自己写回 `trace=2&frame=N`；回到第 0 帧或关掉 2D 视图后，URL 里就不再有任何「只属于实验室」的参数，按规则 4 会被当成导览。因此经开关进入实验室时写 `mode=lab`，从旧链接进入时由 `AttentionTab` 用 replace 补上 `mode=lab`（状态不变，只多一个参数）。
- **切换模式会去掉另一种模式的参数**（`switchMode`）：导览的 URL 里没有 `trace` / `frame`，实验室的 URL 里没有 `lesson` / `step`；`from` 保留。页面内记住两种模式各自的上一次状态，来回切换时恢复。
- **历史记录**：模式内的更新用 replace；切换模式 push 一条，所以浏览器 Back 回到刚才的课程步骤。下方「机制速查」表格的 Open lab（`openMechanism`）写 `mode=lab&mechanism=<id>`。
- 导览参数：`lesson`（章，从 1 起；目前只有第 1 章）、`step`（从 1 起）、`q`（提问词，1–6，对应界面上的 t1–t6，默认 5 即「它」）、`h`（Head，0–3，对应 H0–H3，只在第 7 步使用，默认 0）。`q` / `h` 为默认值时不写入 URL。非法或越界的值被夹到最近的合法值，并把 URL 改写成页面实际显示的状态。
- 应用内进入实验室的新链接用 `labHref(id?, { frame, compare, from, … })`（带 `mode=lab`）；`attentionLabLink` 保持原样（不带 `mode`，靠 `mechanism` 进入实验室）。

### 课程数值与保真说明（`src/lib/attention/lesson.ts`）

界面顶部有一行固定说明：**Teaching values, not model weights · 教学数值，不是真实模型权重——数字是为了能手算而设计的，计算步骤和真实模型一样。**

- 句子：「小猫 追 老鼠 因为 它 饿」（t1–t6），默认提问词是「它」。向量 4 维，四个位置起了名字：animal 动物 / doer 主动方 / action 动作（「饿」这种状态也放在这一维）/ link 连接词。
- 词向量的每个数最多一位小数；W_Q / W_K / W_V 全部是整数矩阵，所以 q / k / v 仍是一位小数，每个分数是四个两位小数乘积之和，可以手算；√d = 2。Wᴼ 是 4 × 16，只含 0、0.5、1。
- 四个 Head 各有一个明确的意图，并且对「它」各自最关注一个不同的词：H0 “Who is it? · 指代” → 小猫（0.59），H1 “What happened? · 动作” → 追（0.73），H2 “Who else? · 另一方” → 老鼠（0.54），H3 “Linking word · 连接词” → 因为（0.71）。第 1–6 步始终用 H0；第 7 步并排显示四个 Head。
- 手算示例（H0，提问词「它」）：q = [1.0, 2.0, −1.0, −1.0]，k(小猫) = [1.0, 1.8, 0.0, 0.0]，分数 = 1.0×1.0 + 2.0×1.8 + (−1.0)×0.0 + (−1.0)×0.0 = 4.6；整行分数 [4.6, −0.6, 1.4, −1.1, 2.5, −0.7]，÷2 后 [2.3, −0.3, 0.7, −0.55, 1.25, −0.35]，「饿」被掩码，Softmax 得 [0.594, 0.044, 0.120, 0.034, 0.208, 0]。
- **真实的部分**：投影（列向量约定 `y = W x`）、点积、÷√d、因果掩码、Softmax、对 V 加权求和、Concat、Wᴼ。`buildLesson` 为每个提问位置计算**全部六个** token 的分数（包括还没出现的），掩码这一步才有东西可挡；因果行与实验室引擎的 `attend` 在前缀上逐数一致（测试核对）。
- **为讲解而做的简化**：维度有名字，且投影后仍在同一组有名字的维度里（真实模型的维度没有名字）；词向量里已经带了一点句子信息（「小猫」是主动方），真实模型里这来自位置编码和前面的层；四个 Head 的意图是手工设计的；课程里没有位置编码，所以没有「看前一个词」这种按位置工作的 Head（H3 找的是连接词，对「它」来说恰好是前一个词）；每个 Head 用 4 维、Concat 为 16 维再投影回 4 维（与实验室相同的扩张式教学投影）；省略 bias、Residual、归一化和 FFN。部分（Head，提问词）组合的权重接近平均，表示这个 Head 对这个词没有明显偏好。
- 课程用自己的句子和数值，不复用实验室的 8 个 token：两边的数字因此不会被误认为应当相同。`lesson.ts` 不 import 实验室引擎（导览 chunk 里不带引擎），自带的 `project` / `softmax` 由测试与引擎的同名函数逐数核对。

### 交互与无障碍

- 步骤条（1–7，当前步 `aria-current="step"`）、图下方的 Prev / Next（内联，不固定在底部）、“Step 3 of 7”。
- 键盘 ← / → 在整个 tab 上换步；以下情况不处理：按着修饰键、事件已被处理（`defaultPrevented`）、目标是 input / select / textarea / 滑块、在 `[role=tablist]`（页面顶部的 tab 条自己用方向键切换）或对话框 / 弹层内。判定在纯函数 `resolveShortcut` 里。
- 换步后焦点移到该步标题；只有标题不在可视区域（或被吸顶导航遮住）时才滚动。`aria-live="polite"` 播报 “Step 3 of 7: Score = Q · K”。
- 每张图的表头都是六个 token 按钮：点任何一个就把它设为提问词（写入 `q`），所有步骤按它重算。
- 图主要是表格（数字本身就是文本）；连线图、三角掩码图和堆叠条带 `role="img"` 与文字摘要。颜色角色全课一致：Q、K、V、score / weight、output 各一种颜色；被掩码的区域用斜线底纹并写明 −∞，不单靠颜色。
- Q、K、V、attention head、dot product、softmax、causal mask、attention weight 加入 `CONCEPTS`，在课文首次出现处是可点开的 `Concept`。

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
- 应用自己生成的实验室链接都带明确的机制和一个非平凡的帧：导览末尾与「Start with plain attention」→ MHA 的 frame 45；演进页的机制标签与故事节拍（`attentionLabLink`）→ `trace=2&frame=45`。没有 `mechanism` 的旧链接仍然打开 GQA。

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

  覆盖：默认演进图（30 个节点、17 条连线、标签不重叠不截断、文字 ≥12px）、选中节点 → 底部提示行与档案（段落顺序、状态徽标、折叠的「N axes unchanged」、默认收起的 Evidence & sources、Baseline 切换）、谱系条（链的顺序与徽标、分支、当前项 `aria-current`、点击切换模型且保留视图与节拍、无谱系的提示）、键盘导航（方向键 / Home / End / Enter / Space / Esc 与 roving tabindex）、故事节拍高亮与 Prev / Next、旧链接（`model=`、`models=a,b`）与未知 id、列表视图的搜索与写入 URL 的 vendor / feature 筛选、0 结果、按厂商分组、对比托盘 → 面板 → Esc / Back 关闭、只看差异、Term 弹层（打开 / Esc / 焦点归还 / 对话框内）、机制链接进入 Attention tab（带 `mechanism` + `from`、不带 `model`）与 tab 往返恢复 `evo` / `beat`、900px 下图在自己的盒子里横向滚动且泳道表头吸附、390×844 两个视图无横向溢出（紧凑圆点图、触控目标 ≥40px、托盘在底部 tab 栏之上、对比面板按维度堆叠、Term 底部抽屉），以及 `reducedMotion: 'reduce'` 下整套桌面流程重跑一遍。脚本里的断言都轮询等待：URL 状态由 React Router 放在 transition 里提交，DOM 会比点击晚几帧。
- **Attention 导览与 Guide | Lab 路由**：`scripts/attention-guide-repro.mjs`（Node Playwright，只跑 Chromium）。

  ```bash
  # 先运行 npm run dev；默认 http://localhost:5173，也可传入地址或设 ATTENTION_BASE
  node scripts/attention-guide-repro.mjs [baseUrl] [--shots <截图目录>]
  ```

  脚本通过 Vite 的 SSR loader 直接加载 `src/lib/attention/lesson.ts`，屏幕上的每个数字都与 `buildLesson(LESSON_FIXTURE)` 比较（脚本里没有第二份算法）。覆盖：`tab=attention` 与旧书签 `trace=2&frame=0` 进入导览；七步分别经步骤条、Next / Prev、← / → 到达，标题、进度、实验室阶段、公式条点亮的项、焦点与播报；每一步的图与 Try it（投影逐行、先猜再看、点分数看算式、掩码三角与前后挪动、缩放开关、逐 token 贡献、四个 Head 与 Concat / Wᴼ）；换提问词后各步重算；刷新与分享链接恢复 `step` / `q` / `h`，非法值被夹住；← / → 不抢页面 tab 条、滑块、select、文本框和 Concept 弹层的方向键；tab 往返恢复课程步骤；导览模式下没有 `canvas`、不请求实验室与 three.js；模式切换 push 一条历史、实验室写回 `frame` 和刷新后仍在实验室、Back 回到原步骤；所有旧链接与本文档里的 Attention 链接仍打开实验室且状态不变；课程末尾的 Open in the Lab、机制速查表、演进页的机制标签与故事节拍链接都进入实验室；390×844 下每一步无横向溢出、文字 ≥12px、触控目标 ≥40px；`reducedMotion: 'reduce'` 下整套桌面流程重跑，且没有任何元素带 transition / animation、页面不会自己前进。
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

### 实验室可读性改版验收记录（2026-12-07）

- `npm run typecheck`、`npm run build` 通过；`npm test` 149 个文件 / 3,094 项通过。新增：`layout2d.test.ts`（13 种机制 × 48 帧 × 358 / 560 / 1100px × 三种 Head 焦点：不出界、不重叠、边的端点落在节点上、非回写边不向上、标签估算宽度不超框、竖线零相交、权重编码单调；另在 300–352px 复查）、`captions.test.ts`、`playback.test.ts`、`formulaFocus.test.ts`，以及 `shortcuts.test.ts` 的实验室键位。引擎与理论文本未改，`engine.test.ts` / `sceneGraph.test.ts` 原有断言不变。
- `scripts/attention-lab-repro.mjs` 21 / 21（QA 第 1 轮后新增 3 步）、`scripts/attention-guide-repro.mjs` 35 / 35、`scripts/evolution-repro.mjs` 30 / 30，在 dev server（StrictMode）和生产构建的 `vite preview` 上各跑一遍。
- 产物：实验室 chunk 126.5 kB（gzip 46.3 kB）+ CSS 26.6 kB；three.js 所在的 `TraceScene` chunk 562.2 kB（gzip 141.3 kB）只在 `view=3d` 时请求，默认不请求（脚本断言）。

### Attention Trace v2 验收（2026-09-13）

详见 [逐机制核验与验收记录](attention-theory-audit.md)。生产构建来自仅包含本次 Attention 修正的独立 checkout。当时的浏览器脚本（`scripts/architecture-repro.py`）已由 `scripts/attention-lab-repro.mjs` 取代；核验生产页面：`node scripts/attention-lab-repro.mjs https://llm-pro.cn`。

连续拖动／快速单步先更新本地画面，停止变化 400 ms 后合并保存 frame 到 URL；机制、视图与 Head 切换同时保存当前位置。这样避免 WebKit 的 history 写入频率限制。浏览器验收包含 20 次连续快速 seek、最终 URL 和刷新恢复。
