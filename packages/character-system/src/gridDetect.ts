/**
 * Automatic sprite-sheet grid detection (pure, pixel-accessor based).
 *
 * The editor decodes the imported PNG on a canvas and passes an alpha
 * accessor; this module finds the repeating cell size by looking at runs
 * of occupied vs fully transparent columns/rows:
 *
 * - Columns with any opaque pixel form occupied segments separated by
 *   transparent gaps. The most common segment width (ties → the larger
 *   one, i.e. merged cells win) becomes the suggested frame width, and
 *   segment count becomes the suggested column count.
 * - Rows are analyzed the same way independently.
 *
 * Degenerate images (single blob touching all edges, fully transparent)
 * fall back to the whole image as one frame.
 */

export type AlphaAt = (x: number, y: number) => number;

export interface SuggestedGrid {
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
}

interface RunAxis {
  frameSize: number;
  count: number;
}

function analyzeAxis(size: number, occupiedAt: (i: number) => boolean): RunAxis {
  if (size <= 0) {
    return { frameSize: 1, count: 1 };
  }
  const segments: Array<{ start: number; length: number }> = [];
  let i = 0;
  while (i < size) {
    if (!occupiedAt(i)) {
      i += 1;
      continue;
    }
    const start = i;
    while (i < size && occupiedAt(i)) {
      i += 1;
    }
    segments.push({ start, length: i - start });
  }
  if (segments.length === 0) {
    return { frameSize: size, count: 1 };
  }
  // Most frequent segment length; ties prefer the larger length.
  const freq = new Map<number, number>();
  for (const seg of segments) {
    freq.set(seg.length, (freq.get(seg.length) ?? 0) + 1);
  }
  let bestLength = segments[0]!.length;
  let bestCount = freq.get(bestLength) ?? 0;
  for (const [length, count] of freq) {
    if (count > bestCount || (count === bestCount && length > bestLength)) {
      bestLength = length;
      bestCount = count;
    }
  }

  // If segments vary because sprites touch, the modal length may still
  // overcount columns when one segment spans the whole axis: then there
  // is nothing to infer beyond "one frame across".
  if (segments.length === 1 && segments[0]!.start === 0 && segments[0]!.length === size) {
    return { frameSize: size, count: 1 };
  }

  // Expand the modal segment size to a pitch that tiles the image: use
  // the median gap to estimate pitch, then count = round(size / pitch).
  const gaps: number[] = [];
  for (let s = 0; s + 1 < segments.length; s += 1) {
    gaps.push(segments[s + 1]!.start - (segments[s]!.start + segments[s]!.length));
  }
  const sortedGaps = [...gaps].sort((a, b) => a - b);
  const medianGap = sortedGaps.length > 0 ? sortedGaps[Math.floor(sortedGaps.length / 2)]! : 0;
  const pitch = bestLength + medianGap;
  const count = Math.max(1, Math.round(size / pitch));
  const frameSize = Math.max(1, Math.floor((size - medianGap * Math.max(0, count - 1)) / count));
  return { frameSize, count };
}

export function suggestGrid(width: number, height: number, alphaAt: AlphaAt): SuggestedGrid {
  const columnOccupied = new Array<boolean>(width).fill(false);
  const rowOccupied = new Array<boolean>(height).fill(false);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (alphaAt(x, y) > 0) {
        columnOccupied[x] = true;
        rowOccupied[y] = true;
      }
    }
  }
  const cols = analyzeAxis(width, (i) => columnOccupied[i] ?? false);
  const rows = analyzeAxis(height, (i) => rowOccupied[i] ?? false);
  return {
    frameWidth: cols.frameSize,
    frameHeight: rows.frameSize,
    columns: cols.count,
    rows: rows.count,
  };
}
