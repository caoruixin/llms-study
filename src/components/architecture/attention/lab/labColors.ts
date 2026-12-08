// Colour and pattern semantics of the Lab, in one place. See Legend.tsx for how each is explained on screen.
//   · a Query Head is a HUE (these four, unchanged from Trace v2);
//   · a KV group is a POSITION (its cache row) plus a bracket label — never a hue;
//   · a storage type is a FILL PATTERN (lab.css `.arch-lab-pat-*`, and the SVG patterns in SceneDiagram2D);
//   · a weight is a THICKNESS and a bar, relative to the largest weight in its row.
import type { StorageObject } from '../../../../lib/attention/engine'

export const HEAD_HUES = ['#a32b42', '#7651bb', '#168a88', '#b27519'] as const

export type StorageKind = StorageObject['kind']
export const STORAGE_KINDS: readonly StorageKind[] = ['kv', 'window', 'index', 'compressor', 'state', 'topk', 'candidate']
export const STORAGE_LABELS: Record<StorageKind, { label: string; chinese: string }> = {
  kv: { label: 'Main KV', chinese: '主缓存' },
  window: { label: 'Window KV', chinese: '窗口缓存' },
  index: { label: 'Indexer K', chinese: '索引 key' },
  compressor: { label: 'Compression buffer', chinese: '待压缩的原始输入' },
  state: { label: 'Recurrent state', chinese: '递归状态' },
  topk: { label: 'Top-K IDs', chinese: '选中的编号' },
  candidate: { label: 'Candidate pool', chinese: '候选池' },
}
