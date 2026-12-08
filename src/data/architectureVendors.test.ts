import { describe, expect, it } from 'vitest'
import { FAMILIES, VENDORS, getVendor, isFamily, vendorOfFamily, vendorsInUse } from './architectureVendors'

describe('Architecture vendor registry', () => {
  it('lists each vendor once, in the curated order', () => {
    expect(new Set(VENDORS.map(v => v.id)).size).toBe(VENDORS.length)
    expect(new Set(VENDORS.map(v => v.name)).size).toBe(VENDORS.length)
    expect(VENDORS.slice(0, 5).map(v => v.id)).toEqual(['deepseek', 'qwen', 'moonshot', 'zai', 'minimax'])
    for (const v of VENDORS) { expect(v.name.trim()).toBe(v.name); expect(v.name.length).toBeGreaterThan(0); expect(v.chinese.length).toBeGreaterThan(0); expect(v.organizations.length).toBeGreaterThan(0) }
    const organizations = VENDORS.flatMap(v => v.organizations)
    expect(new Set(organizations).size).toBe(organizations.length)
  })
  it('maps every family to a registered vendor and every vendor to at least one family', () => {
    for (const [family, { vendor }] of Object.entries(FAMILIES)) { expect(getVendor(vendor), family).toBeDefined(); expect(vendorOfFamily(family).id).toBe(vendor) }
    for (const v of VENDORS) expect(Object.values(FAMILIES).some(f => f.vendor === v.id), v.id).toBe(true)
    expect(vendorOfFamily('Kimi').name).toBe('Moonshot')
    expect(vendorOfFamily('GLM').name).toBe('Z.ai')
    expect(vendorOfFamily('Qwen').name).toBe('Qwen')
  })
  it('fails loudly for an unregistered family instead of inventing a vendor', () => {
    expect(isFamily('Qwen')).toBe(true)
    expect(isFamily('qwen')).toBe(false)
    expect(isFamily('toString')).toBe(false)
    expect(() => vendorOfFamily('Unknown')).toThrow(/not registered/)
    expect(() => vendorOfFamily('阿里 Qwen')).toThrow(/not registered/)
  })
  it('reports the vendors in use once each, keeping the curated order', () => {
    expect(vendorsInUse([{ vendorId: 'nvidia' }, { vendorId: 'qwen' }, { vendorId: 'qwen' }, { vendorId: 'deepseek' }]).map(v => v.name)).toEqual(['DeepSeek', 'Qwen', 'NVIDIA'])
    expect(vendorsInUse([])).toEqual([])
  })
})
