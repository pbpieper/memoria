/**
 * The pyramid: one fixed structure per text, the same for every person.
 *
 *   text            the whole piece
 *   link i          the seam between chunk i and chunk i+1 (last line of i + first line of i+1)
 *   chunk i         a section
 *   line i.j        a single line
 *
 * Every block knows which flat line numbers it covers, so a miss on any line can be
 * traced to the chunk and the link it belongs to.
 */

import type { Skit } from '@/types/skit'

export type BlockKind = 'text' | 'link' | 'chunk' | 'line'

/** Higher in the pyramid = smaller number. The scheduler tests the highest due block first. */
export const LEVEL: Record<BlockKind, number> = { text: 0, link: 1, chunk: 2, line: 3 }

export interface Block {
  id: string
  kind: BlockKind
  label: string
  parent: string | null
  children: string[]
  /** Flat line numbers (0-based across the whole text) this block covers. */
  lines: number[]
}

export interface PyramidLine {
  speaker: string
  text: string
  chunkIndex: number
}

export interface Pyramid {
  textId: string
  title: string
  lines: PyramidLine[]
  blocks: Record<string, Block>
  /** Block ids from top to bottom: text, links, chunks, lines. */
  order: string[]
}

export const lineId = (n: number) => `L${n}`
export const chunkId = (i: number) => `C${i}`
export const linkId = (i: number) => `K${i}`
export const TEXT_ID = 'T'

export function buildPyramid(skit: Pick<Skit, 'id' | 'title' | 'chunks'>): Pyramid {
  const lines: PyramidLine[] = []
  const blocks: Record<string, Block> = {}
  const chunkIds: string[] = []
  const lineIds: string[] = []
  const linkIds: string[] = []

  const chunks = skit.chunks.filter(c => c.lines.length > 0)

  chunks.forEach((chunk, ci) => {
    const covered: number[] = []
    chunk.lines.forEach((l, li) => {
      const n = lines.length
      lines.push({ speaker: l.speaker, text: l.text, chunkIndex: ci })
      covered.push(n)
      const id = lineId(n)
      blocks[id] = { id, kind: 'line', label: `Line ${ci + 1}.${li + 1}`, parent: chunkId(ci), children: [], lines: [n] }
      lineIds.push(id)
    })
    const id = chunkId(ci)
    blocks[id] = {
      id, kind: 'chunk', label: chunk.label ? `${ci + 1}. ${chunk.label}` : `Chunk ${ci + 1}`,
      parent: TEXT_ID, children: covered.map(lineId), lines: covered,
    }
    chunkIds.push(id)
  })

  // Seams between neighbouring chunks
  for (let ci = 0; ci + 1 < chunkIds.length; ci++) {
    const a = blocks[chunkIds[ci]].lines
    const b = blocks[chunkIds[ci + 1]].lines
    const covered = [a[a.length - 1], b[0]]
    const id = linkId(ci)
    blocks[id] = {
      id, kind: 'link', label: `Seam ${ci + 1}→${ci + 2}`,
      parent: TEXT_ID, children: covered.map(lineId), lines: covered,
    }
    linkIds.push(id)
  }

  blocks[TEXT_ID] = {
    id: TEXT_ID, kind: 'text', label: 'Full text', parent: null,
    children: chunkIds, lines: lines.map((_, n) => n),
  }

  return { textId: skit.id, title: skit.title, lines, blocks, order: [TEXT_ID, ...linkIds, ...chunkIds, ...lineIds] }
}

/** The children of a block that contain at least one of the missed lines. */
export function failingChildren(p: Pyramid, blockId: string, missedLines: number[]): string[] {
  const missed = new Set(missedLines)
  return p.blocks[blockId].children.filter(c => p.blocks[c].lines.some(n => missed.has(n)))
}
