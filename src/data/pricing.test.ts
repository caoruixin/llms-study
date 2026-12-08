// 价目数据一致性（对应 PLAN-page-audit-fixes.md P1-13）：
// - validUntil 为 YYYY-MM-DD 且可解析；「限时」措辞的行必须有 validUntil，或在 notes 里指明时限见官方/来源
// - isPromoExpired：validUntil 当天仍有效，次日起过期；无 validUntil 永不判过期
// - cases.ts 引用限时价的案例，其 priceValidUntil 与 pricing.ts 对应行同源（防两处漂移）
// - 结构守卫（2026-12 刷新时补）：行主键唯一、来源与时点格式、价格取值、缓存价不高于输入价、
//   核对日已过期的限时价不得当作现价登记
import { describe, expect, it } from 'vitest'
import { isPromoExpired, PRICING, PRICING_VERIFIED_ON } from './pricing'
import { WORKED_CASES } from './cases'

describe('validUntil 格式与限时措辞', () => {
  it('validUntil 均为 YYYY-MM-DD 且是合法日期', () => {
    for (const p of PRICING) {
      if (p.validUntil === undefined) continue
      expect(p.validUntil, `${p.provider}|${p.modelId} validUntil 格式`).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(Number.isNaN(new Date(`${p.validUntil}T00:00:00`).getTime())).toBe(false)
    }
  })

  it('notes 含「限时」的行：要么有 validUntil，要么 notes 指明时限以官方/来源为准', () => {
    const rows = PRICING.filter((p) => p.notes?.includes('限时'))
    expect(rows.length).toBeGreaterThan(0)
    for (const p of rows) {
      const ok = p.validUntil !== undefined || /官方|来源|定价页/.test(p.notes ?? '')
      expect(ok, `${p.provider}|${p.modelId} 的「限时」措辞既无 validUntil 也未指向来源`).toBe(true)
    }
  })
})

describe('isPromoExpired', () => {
  it('截止日当天仍有效，次日起过期；无 validUntil 永不过期', () => {
    expect(isPromoExpired('2026-08-31', new Date('2026-08-31T12:00:00'))).toBe(false)
    expect(isPromoExpired('2026-08-31', new Date('2026-09-01T00:00:01'))).toBe(true)
    expect(isPromoExpired('2026-08-31', new Date('2026-08-07T12:00:00'))).toBe(false)
    expect(isPromoExpired(undefined, new Date('2099-01-01T00:00:00'))).toBe(false)
    expect(isPromoExpired(null, new Date('2099-01-01T00:00:00'))).toBe(false)
  })
})

describe('cases.ts 限时价与 pricing.ts 同源', () => {
  // 2026-12-08：sonnet 行由 claude-sonnet-5 换为 claude-sonnet-5-5（同为 $2/$10 标准价、无限时价），案例同步改指新行
  // → 断言保持「两处必须同源」：一处有 validUntil 另一处没有，同样判失败
  it('roi-global-saas 案例的 priceValidUntil = claude-sonnet-5-5 行的 validUntil（双方都无限时价时也须一致）', () => {
    const c = WORKED_CASES.find((x) => x.id === 'roi-global-saas')
    const p = PRICING.find((x) => x.modelId === 'claude-sonnet-5-5')
    expect(c).toBeDefined()
    expect(p).toBeDefined()
    expect(c!.priceValidUntil).toBe(p!.validUntil)
    // 案例正文引用的就是这一行：模型 id 与输入/输出标价都要在方案 A 的标题里对得上
    const planA = c!.sections.find((sec) => sec.title.includes('方案 A'))
    expect(planA).toBeDefined()
    expect(planA!.title).toContain(p!.modelId)
    expect(planA!.title).toContain(`$${p!.inputPerMTok}/$${p!.outputPerMTok}`)
  })
})

describe('价目行结构守卫', () => {
  const key = (p: (typeof PRICING)[number]) => `${p.provider}|${p.modelId}`

  it('PRICING_VERIFIED_ON 为合法的 YYYY-MM-DD', () => {
    expect(PRICING_VERIFIED_ON).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Number.isNaN(new Date(`${PRICING_VERIFIED_ON}T00:00:00`).getTime())).toBe(false)
  })

  it('行主键 provider|modelId 唯一（EconomicsPanel / LifecycleSim 的下拉以它为 key）', () => {
    const keys = PRICING.map(key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('每行有 https 的 sourceUrl，asOf 为 YYYY-MM 且不晚于核对日所在月份', () => {
    const verifiedMonth = PRICING_VERIFIED_ON.slice(0, 7)
    for (const p of PRICING) {
      expect(p.sourceUrl, `${key(p)} sourceUrl`).toMatch(/^https:\/\/[^\s/]+\.[^\s/]+/)
      expect(p.asOf, `${key(p)} asOf 格式`).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/)
      expect(p.asOf <= verifiedMonth, `${key(p)} asOf ${p.asOf} 晚于核对月份 ${verifiedMonth}`).toBe(true)
    }
  })

  it('价格为正的有限数或 null；缓存命中价不高于输入价', () => {
    for (const p of PRICING) {
      for (const [field, v] of [
        ['inputPerMTok', p.inputPerMTok],
        ['outputPerMTok', p.outputPerMTok],
        ['cachedInputPerMTok', p.cachedInputPerMTok],
      ] as const) {
        if (v === null) continue
        expect(Number.isFinite(v) && v > 0, `${key(p)} ${field}=${v} 应为正数`).toBe(true)
      }
      if (p.cachedInputPerMTok !== null && p.inputPerMTok !== null) {
        expect(p.cachedInputPerMTok, `${key(p)} 缓存命中价高于输入价`).toBeLessThanOrEqual(p.inputPerMTok)
      }
    }
  })

  it('上下文与最大输出为正数或 null', () => {
    for (const p of PRICING) {
      for (const [field, v] of [
        ['contextK', p.contextK],
        ['maxOutputK', p.maxOutputK],
      ] as const) {
        if (v === null) continue
        expect(Number.isFinite(v) && v > 0, `${key(p)} ${field}=${v} 应为正数`).toBe(true)
      }
    }
  })

  it('最大输出记「默认单次上限」：必须小于上下文（可上调到与上下文等大的天花板只写在 notes）', () => {
    for (const p of PRICING) {
      if (p.maxOutputK === null || p.contextK === null) continue
      expect(p.maxOutputK < p.contextK, `${key(p)} maxOutputK ${p.maxOutputK} 不应 ≥ contextK ${p.contextK}`).toBe(true)
    }
  })

  it('同一个模型 ID 的多行（如国际站 / 国内站）上下文与最大输出一致', () => {
    const byId = new Map<string, (typeof PRICING)[number]>()
    for (const p of PRICING) {
      const first = byId.get(p.modelId)
      if (!first) {
        byId.set(p.modelId, p)
        continue
      }
      expect(p.contextK, `${key(p)} 与 ${key(first)} 的 contextK 不一致`).toBe(first.contextK)
      expect(p.maxOutputK, `${key(p)} 与 ${key(first)} 的 maxOutputK 不一致`).toBe(first.maxOutputK)
    }
  })

  it('validUntil 不早于核对日：核对时已过期的限时价不应作为现价登记', () => {
    for (const p of PRICING) {
      if (p.validUntil === undefined) continue
      expect(p.validUntil >= PRICING_VERIFIED_ON, `${key(p)} validUntil ${p.validUntil} 早于核对日 ${PRICING_VERIFIED_ON}`).toBe(true)
    }
  })
})
