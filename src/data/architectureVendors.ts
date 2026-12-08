// Vendor / family registry for the Architecture Atlas.
// A catalog entry only declares its `family`; the vendor is DERIVED here, so two spellings of one vendor
// (the old `'阿里 Qwen'` vs `'Qwen'`, `'智谱 Z.ai'` vs `'Z.ai'`) cannot reappear in the Provider filter.
// `src/data/models.ts` keeps its own free-text vendor for the /inference calculators and is not read for this.

export type VendorId = 'deepseek' | 'qwen' | 'moonshot' | 'zai' | 'minimax' | 'google' | 'mistral' | 'nvidia' | 'meta'
export interface ArchitectureVendor {
  id: VendorId
  name: string // English display name, shown in the Provider filter and on cards
  chinese: string // Chinese name, indexed by search
  organizations: string[] // official Hugging Face organizations whose repositories may back a profile
}
// Array order is the curated display order (Provider filter, and vendor lanes later): DeepSeek, Qwen, Kimi,
// GLM / Z.ai and MiniMax first, then the remaining vendors.
export const VENDORS: ArchitectureVendor[] = [
  { id: 'deepseek', name: 'DeepSeek', chinese: '深度求索', organizations: ['deepseek-ai'] },
  { id: 'qwen', name: 'Qwen', chinese: '阿里通义千问', organizations: ['Qwen'] },
  { id: 'moonshot', name: 'Moonshot', chinese: '月之暗面 Kimi', organizations: ['moonshotai'] },
  { id: 'zai', name: 'Z.ai', chinese: '智谱', organizations: ['zai-org'] },
  { id: 'minimax', name: 'MiniMax', chinese: '稀宇科技', organizations: ['MiniMaxAI'] },
  { id: 'google', name: 'Google DeepMind', chinese: '谷歌 DeepMind', organizations: ['google'] },
  { id: 'mistral', name: 'Mistral AI', chinese: 'Mistral AI', organizations: ['mistralai'] },
  { id: 'nvidia', name: 'NVIDIA', chinese: '英伟达', organizations: ['nvidia'] },
  { id: 'meta', name: 'Meta', chinese: 'Meta', organizations: ['meta-llama'] },
]

export type FamilyId = 'DeepSeek' | 'Qwen' | 'Kimi' | 'GLM' | 'MiniMax' | 'Gemma' | 'Mistral' | 'Nemotron' | 'Llama'
export const FAMILIES: Record<FamilyId, { vendor: VendorId }> = {
  DeepSeek: { vendor: 'deepseek' },
  Qwen: { vendor: 'qwen' },
  Kimi: { vendor: 'moonshot' },
  GLM: { vendor: 'zai' },
  MiniMax: { vendor: 'minimax' },
  Gemma: { vendor: 'google' },
  Mistral: { vendor: 'mistral' },
  Nemotron: { vendor: 'nvidia' },
  Llama: { vendor: 'meta' },
}

export function getVendor(id: string): ArchitectureVendor | undefined { return VENDORS.find(v => v.id === id) }
export function isFamily(family: string): family is FamilyId { return Object.prototype.hasOwnProperty.call(FAMILIES, family) }
/** Vendor of a family. Throws for an unregistered family: register it in FAMILIES instead of typing a vendor name. */
export function vendorOfFamily(family: string): ArchitectureVendor {
  const vendor = isFamily(family) ? getVendor(FAMILIES[family].vendor) : undefined
  if (!vendor) throw new Error(`Architecture catalog: family "${family}" is not registered in FAMILIES / VENDORS`)
  return vendor
}
/** Vendors that actually appear in a list of entries, in the curated order. */
export function vendorsInUse(entries: readonly { vendorId: string }[]): ArchitectureVendor[] {
  const used = new Set(entries.map(e => e.vendorId))
  return VENDORS.filter(v => used.has(v.id))
}
