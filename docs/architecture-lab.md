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
- Head Sharing / Latent KV：`/#/architecture?tab=attention&mechanism=gqa&compare=mla&trace=2&frame=45`
- Recurrent State：`/#/architecture?tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46`
- Cross-layer sharing：`/#/architecture?tab=attention&mechanism=csa2&trace=2&frame=44`
- 强制二维：追加 `&view=2d`
- 从模型卡进入机制：`/#/architecture?tab=attention&mechanism=csa2&from=deepseek-v41-flash`

`tab`、演进页的 `model` / `models` / `evo` / `cmp` / `beat` / `vendor` / `feature`，以及 Attention 页的 `mechanism`、`compare`、`trace`、`frame`、`head`、`head2`、`view` 和 `from` 写入 hash 路由的 query，刷新和复制链接可恢复。每个 tab 只拥有自己的参数（`src/lib/architectureUrl.ts` 的 `TAB_PARAMS`）；切换 tab 时丢弃目标 tab 不拥有的参数，并从页面内的 per-tab 记忆恢复该 tab 上一次的状态（包括演进页的视图与故事节拍）。机制链接带 `from=<modelId>`（仅表示来源），不把 `model` 带进 Attention tab。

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

旧链接保持原意：没有 `evo` 且 `models` 含两个及以上有效 id → 列表视图并打开对比面板；没有 `evo` 只有 `model` → 演进图并选中该模型。因此页面只在省略会改变含义时才写 `evo`（列表视图，或已选两个以上对比模型）。搜索文字、列表的排序方式与 Baseline 选择属于当前浏览状态，不进 URL。Trace v2 使用 8 × 6 = 48 帧；不含 `trace=2` 的旧链接按原 token 与操作语义迁移（例如原 MHA frame=37 → v2 frame=45）。`head` / `head2` 缺省为 All Heads；指定 0–3 只改变强调。播放中每次只推进一个计算阶段；回放从同一固定轨迹读取，不累计浮点误差。播放控件组聚焦后，Space 播放／暂停，左右箭头单步；滑块、原生 select、折叠卡片与二维选择器可通过键盘操作。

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
| `src/lib/attention/engine.ts` | 确定性的投影、选择、Softmax、输出、缓存记账和 State 轨迹 |
| `src/lib/attention/sceneGraph.ts` | 将本阶段轨迹转换为带对象 ID 的语义节点和有效路径，不重新计算 Attention |
| `src/data/attentionTheory.ts` | 13 种机制的官方章节、已实现过程、省略项和教学公式 |
| `src/lib/kdaEngine.ts` | 已有 GDN / KDA 数值核；实验室复用其中的状态更新函数 |
| `src/components/ModelEvolution.tsx` | 演进页的编排层：状态全部来自 URL（`readEvolutionState`），组合 `src/components/evolution/*` |
| `src/components/architecture/AttentionLab.tsx` | 共享时间轴、数值解释、二维回退与状态增长图 |
| `src/components/architecture/TraceScene.tsx` | Three.js 场景、OrbitControls、raycast 选择和资源释放 |
| `src/data/attention.ts` | 13 种机制的速查表与实验室入口 |

数值内核不依赖 React 或 Three.js。`AttentionTrace v2 → AttentionStep → HeadTrace / MergeTrace / IndexTrace / stageStorage` 记录所有 Heads、输出合并、选择归属与逐阶段存储快照。`buildSceneFrame` 生成语义节点与本阶段允许的边；3D、2D、Inspector、Weights 与账本读取同一轨迹。普通机制只显示一个实际计算层；CED / CSA2 使用独立的跨层结构轨迹，不借用 MLA 输出。全 Heads 总览为默认，焦点不会隐藏其他 Heads 的计算。

粒子沿可见连线的同一条 QuadraticBezierCurve 运动；所有面板使用共享阶段时钟。暂停冻结运动，回放不累计数值误差；合并路径按 Head Output → Concat → Wᴼ 的依赖顺序运动。动画速度不是吞吐量。节点 ID 含存储对象与所属 Head / Group，点击其他缓存行能读取该行真实张量。

Three.js 仅在 Attention tab 的 3D 视图首次加载。每次更新释放旧 geometry、material；卸载清理 RAF、ResizeObserver、DOM listeners、OrbitControls、WebGLRenderer 与 context。浏览器后台暂停播放。`prefers-reduced-motion`、初始化失败、context lost 使用同一语义图的二维界面。标签为屏幕空间 DOM，默认相机适配场景，手机纵向对照。

旧 `ModelSpec` / `KVSpec` API 保持兼容。目录用 `legacyModelId` 引用旧条目；V4.1、Qwen3.8 等复杂架构不会自动进入旧显存计算器。修正原始 Llama 3 的 8K context 和 DeepSeek V3 的权重许可证，不改变旧计算器公式。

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
npx vitest run src/data src/lib/evolution src/lib/architectureUrl.test.ts src/components/architecture/Term.test.ts src/lib/attention/engine.test.ts src/lib/attention/sceneGraph.test.ts
npm test
npm run build
```

浏览器回归分成两个脚本：

- **演进页**：`scripts/evolution-repro.mjs`（Node Playwright，仓库已固定 1.52，只跑 Chromium）。

  ```bash
  # 先运行 npm run dev；默认 http://localhost:5173，也可传入地址或设 EVOLUTION_BASE
  node scripts/evolution-repro.mjs [baseUrl] [--shots <截图目录>]
  ```

  覆盖：默认演进图（30 个节点、17 条连线、标签不重叠不截断、文字 ≥12px）、选中节点 → 底部提示行与档案（段落顺序、状态徽标、折叠的「N axes unchanged」、默认收起的 Evidence & sources、Baseline 切换）、谱系条（链的顺序与徽标、分支、当前项 `aria-current`、点击切换模型且保留视图与节拍、无谱系的提示）、键盘导航（方向键 / Home / End / Enter / Space / Esc 与 roving tabindex）、故事节拍高亮与 Prev / Next、旧链接（`model=`、`models=a,b`）与未知 id、列表视图的搜索与写入 URL 的 vendor / feature 筛选、0 结果、按厂商分组、对比托盘 → 面板 → Esc / Back 关闭、只看差异、Term 弹层（打开 / Esc / 焦点归还 / 对话框内）、机制链接进入 Attention tab（带 `mechanism` + `from`、不带 `model`）与 tab 往返恢复 `evo` / `beat`、900px 下图在自己的盒子里横向滚动且泳道表头吸附、390×844 两个视图无横向溢出（紧凑圆点图、触控目标 ≥40px、托盘在底部 tab 栏之上、对比面板按维度堆叠、Term 底部抽屉），以及 `reducedMotion: 'reduce'` 下整套桌面流程重跑一遍。脚本里的断言都轮询等待：URL 状态由 React Router 放在 transition 里提交，DOM 会比点击晚几帧。
- **Attention 页**：`scripts/architecture-repro.py`（Python Playwright，Chromium + WebKit）。其中原有的演进页断言已移到上面的脚本，只保留「带 `from=` 进入 Attention tab、不夹带演进页参数」这一条交接检查。

Attention 页的脚本使用 Python Playwright 1.52（与仓库既有浏览器版本一致）：

```bash
python3 -m venv /tmp/architecture-qa
/tmp/architecture-qa/bin/pip install playwright==1.52.0
/tmp/architecture-qa/bin/python -m playwright install chromium webkit
# 先运行 npm run dev
/tmp/architecture-qa/bin/python scripts/architecture-repro.py
```

脚本覆盖从 `from=` 链接进入、切换 tab 时的参数裁剪、前后单步、播放暂停、同步对照、URL 恢复、键盘、13 种机制、旋转缩放、强制二维、reduced motion、WebGL 初始化失败、390px 布局以及 renderer context 释放。报告和截图输出到被忽略的 `output/playwright/attention-v2/`。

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

### Attention Trace v2 验收（2026-09-13）

详见 [逐机制核验与验收记录](attention-theory-audit.md)。生产构建来自仅包含本次 Attention 修正的独立 checkout。浏览器脚本支持 `--base https://llm-pro.cn --output output/playwright/attention-v2-production`，可用同一套检查核验生产页面。

连续拖动／快速单步先更新本地画面，停止变化 400 ms 后合并保存 frame 到 URL；机制、视图与 Head 切换同时保存当前位置。这样避免 WebKit 的 history 写入频率限制。浏览器验收包含 20 次连续快速 seek、最终 URL 和刷新恢复。
