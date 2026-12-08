// agent.ts 数据一致性（对应 PLAN-page-audit-fixes.md P1-18/19）：
// - GRAPH_NODES 的节点/条件边由 kind 字段声明，UI 不按数组下标猜——名称与 kind 必须互相印证
// - 「Token 放大效应」量级断言无实测来源，必须显式标注经验量级（非实测），防止回退成伪精确
// - Kimi 多模态口径与 pricing.ts 条目对齐：两处指同一款模型、同一种说法，不单边改写。
//   2026-12-08：旗舰行换成 kimi-k3.1-pro，官方 API 文档已把它列为多模态模型并支持图像/视频输入，
//   旧的「权重卡自称、API 按文本提供」保留措辞随之在两处一起下线
import { describe, expect, it } from 'vitest'
import { AGENT_ELEMENTS, AGENT_PITFALLS, GRAPH_NODES } from './agent'
import { PRICING } from './pricing'

describe('GRAPH_NODES kind 字段', () => {
  it('每个条目 kind 合法，且名称与 kind 互相印证（条件边 ⇔ kind=edge）', () => {
    expect(GRAPH_NODES.length).toBeGreaterThan(0)
    for (const n of GRAPH_NODES) {
      expect(['node', 'edge'], `${n.id} kind 非法`).toContain(n.kind)
      expect(n.name.includes('条件边'), `${n.id} 的名称与 kind=${n.kind} 不一致`).toBe(n.kind === 'edge')
    }
  })
})

describe('量级断言与事实口径', () => {
  it('「Token 放大效应」的倍数断言标注为经验量级（非实测）', () => {
    const pitfall = AGENT_PITFALLS.find((p) => p.name.includes('Token 放大'))
    expect(pitfall).toBeDefined()
    expect(pitfall!.detail).toContain('经验量级')
    expect(pitfall!.detail).toContain('非实测')
  })

  it('Kimi 多模态措辞与 pricing.ts 条目对齐（同一款模型、同一口径：官方 API 文档列为多模态）', () => {
    const multimodal = AGENT_ELEMENTS.find((e) => e.id === 'multimodal')
    expect(multimodal).toBeDefined()
    expect(multimodal!.what).toContain('Kimi K3.1 Pro')
    expect(multimodal!.what).toContain('官方')

    const k31 = PRICING.find((p) => p.modelId === 'kimi-k3.1-pro')
    expect(k31).toBeDefined()
    expect(k31!.modality).toContain('多模态')
    expect(k31!.sourceUrl).toContain('platform.kimi.ai')
    // 「权重卡自称」的保留措辞要么两处都用、要么两处都不用，防止只改一边
    expect(multimodal!.what.includes('权重卡')).toBe(k31!.modality.includes('权重卡'))
  })
})
