import type { Box } from './square'

const MAX_TILT = 10 // 이보다 크게 기운 건 일부러 찍은 구도로 보고 자동 보정하지 않는다
const BIN = 0.1 // 히스토그램 칸(도)

type EdgeBlock = { u: number; t: number; vertical: boolean; w: number }

/**
 * 8×8 칸마다 모서리 방향을 잰다(구조 텐서).
 * u: 칸 가운데의 가로 위치(사진 가운데 0, 높이로 나눔). t: 모서리 기울기(도, 시계 방향 +, 90도 주기로 접음).
 * 픽셀 하나의 기울기는 계단 모양 가장자리 때문에 0도로 쏠려서 칸 단위로 모은다.
 */
function edgeBlocks(rgba: Uint8ClampedArray, width: number, height: number): EdgeBlock[] {
  const gray = new Float32Array(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114
  const blocks: EdgeBlock[] = []
  const B = 8
  for (let by = 1; by + B < height; by += B) {
    for (let bx = 1; bx + B < width; bx += B) {
      let sxx = 0, syy = 0, sxy = 0
      for (let y = by; y < by + B; y++) {
        for (let x = bx; x < bx + B; x++) {
          const p = (dy: number, dx: number) => gray[(y + dy) * width + x + dx]
          const gx = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1)
          const gy = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1)
          sxx += gx * gx
          syy += gy * gy
          sxy += gx * gy
        }
      }
      const energy = sxx + syy
      if (energy < B * B * 1600) continue // 무늬가 거의 없는 칸
      const coherence = Math.hypot(sxx - syy, 2 * sxy) / energy // 1이면 한 방향 모서리
      if (coherence < 0.6) continue
      // 모서리에 수직인 방향을 90도 주기로 접으면 세로·가로 모서리가 같은 값이 된다.
      const deg = (0.5 * Math.atan2(2 * sxy, sxx - syy) * 180) / Math.PI
      const t = ((((deg + 45) % 90) + 90) % 90) - 45
      if (Math.abs(t) > MAX_TILT) continue
      blocks.push({ u: (bx + B / 2 - width / 2) / height, t, vertical: sxx > syy, w: Math.sqrt(energy) * coherence })
    }
  }
  return blocks
}

/** 가장 많은 칸이 몰린 기울기(±0.5도 창의 가중 평균). 한 방향으로 20% 이상 모이지 않으면 null. */
function modeTilt(blocks: EdgeBlock[]): number | null {
  const bins = new Float64Array(Math.round((2 * MAX_TILT) / BIN) + 1)
  let total = 0
  for (const b of blocks) {
    bins[Math.round((b.t + MAX_TILT) / BIN)] += b.w
    total += b.w
  }
  if (!total) return null
  const half = Math.round(0.5 / BIN)
  let best = -1, bestMass = 0
  for (let i = 0; i < bins.length; i++) {
    let m = 0
    for (let j = Math.max(0, i - half); j <= Math.min(bins.length - 1, i + half); j++) m += bins[j]
    if (m > bestMass) {
      bestMass = m
      best = i
    }
  }
  if (bestMass / total < 0.2) return null
  let sum = 0, w = 0
  for (let j = Math.max(0, best - half); j <= Math.min(bins.length - 1, best + half); j++) {
    sum += bins[j] * (j * BIN - MAX_TILT)
    w += bins[j]
  }
  return sum / w
}

/**
 * 사진이 기운 각도(도, 시계 방향 +). 물건의 세로·가로 모서리 방향을 모아 가장 많은 각도를 고른다.
 * 곧은 모서리가 부족하면 null(동그랗거나 모양이 불규칙한 물건).
 * 바로잡으려면 -tilt만큼 돌린다.
 */
export function estimateTilt(rgba: Uint8ClampedArray, width: number, height: number): number | null {
  const tilt = modeTilt(edgeBlocks(rgba, width, height))
  if (tilt === null) return null
  return Math.abs(tilt) < 0.2 ? 0 : Math.round(tilt * 10) / 10
}

export type Correction = { angle: number; keystone: number }
export const MAX_KEYSTONE = 0.3

/**
 * 회전과 세로 사다리꼴을 함께 잰다. 바로잡을 값을 돌려준다(angle: 돌릴 각도, keystone: warpX에 넣을 값).
 * 비스듬히 찍으면 세로 모서리의 기울기가 가로 위치에 따라 달라진다: t = A + B·u.
 * A는 회전, B는 사다리꼴. 가로 모서리는 사다리꼴과 상관없이 A만 따른다.
 */
export function estimateCorrection(rgba: Uint8ClampedArray, width: number, height: number): Correction | null {
  const blocks = edgeBlocks(rgba, width, height)
  const start = modeTilt(blocks)
  if (start === null) return null
  let A = start, B = 0
  // 글자 같은 다른 방향 칸은 빼고(현재 모델에서 1.5도 안쪽만) 가중 최소제곱을 몇 번 반복한다.
  for (let round = 0; round < 4; round++) {
    let sw = 0, su = 0, suu = 0, st = 0, sut = 0, vw = 0
    for (const b of blocks) {
      const fit = A + (b.vertical ? B * b.u : 0)
      if (Math.abs(b.t - fit) > 1.5) continue
      const u = b.vertical ? b.u : 0
      sw += b.w
      su += b.w * u
      suu += b.w * u * u
      st += b.w * b.t
      sut += b.w * u * b.t
      if (b.vertical) vw += b.w
    }
    if (!sw) break
    const det = sw * suu - su * su
    // 세로 모서리가 한쪽에만 있으면 사다리꼴을 믿을 수 없다.
    if (vw / sw < 0.2 || det / (sw * sw) < 0.005) {
      A = st / sw
      B = 0
    } else {
      A = (st * suu - su * sut) / det
      B = (sw * sut - su * st) / det
    }
  }
  let keystone = (B * Math.PI) / 180
  keystone = Math.max(-MAX_KEYSTONE, Math.min(MAX_KEYSTONE, keystone))
  const angle = Math.abs(A) < 0.2 ? 0 : -Math.round(A * 10) / 10
  return { angle: angle || 0, keystone: Math.abs(keystone) < 0.005 ? 0 : Math.round(keystone * 1000) / 1000 }
}

/** 세로 사다리꼴 펴기: 행마다 가운데를 기준으로 가로로 늘이거나 줄인다. 바뀐 캔버스 너비. */
export const warpWidth = (width: number, keystone: number) => Math.ceil(width * (1 + Math.abs(keystone) / 2) - 1e-6) // 1e-6: 100×1.1이 110.00000000000001이 되는 오차

/** 원본 점 (x, y)가 펴진 캔버스에서 놓일 x. y는 그대로. */
export const warpX = (x: number, y: number, keystone: number, width: number, height: number) =>
  warpWidth(width, keystone) / 2 + (x - width / 2) * (1 + (keystone * (y - height / 2)) / height)

/** 피사체 외곽 점을 사다리꼴 펴기한 자리로 옮긴다. */
export function warpEdges(edges: Float32Array, keystone: number, width: number, height: number): Float32Array {
  const out = new Float32Array(edges.length)
  for (let i = 0; i < edges.length; i += 2) {
    out[i] = warpX(edges[i], edges[i + 1], keystone, width, height)
    out[i + 1] = edges[i + 1]
  }
  return out
}

/** 행마다 가장 왼쪽·오른쪽 불투명 픽셀의 네 모서리 점 [x, y, ...]. 어느 각도로 돌려도 피사체 상자를 정확히 구할 수 있다. */
export function rowEdges(rgba: Uint8ClampedArray, width: number, height: number, threshold = 10): Float32Array {
  const pts: number[] = []
  for (let y = 0; y < height; y++) {
    let l = -1, r = -1
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > threshold) {
        if (l < 0) l = x
        r = x
      }
    }
    if (l >= 0) pts.push(l, y, r + 1, y, l, y + 1, r + 1, y + 1)
  }
  return new Float32Array(pts)
}

/** (cx, cy)를 중심으로 angle도(시계 방향 +) 돌렸을 때 피사체를 감싸는 상자. */
export function rotatedBounds(edges: Float32Array, angle: number, cx: number, cy: number): Box {
  const t = (angle * Math.PI) / 180
  const c = Math.cos(t), s = Math.sin(t)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (let i = 0; i < edges.length; i += 2) {
    const dx = edges[i] - cx, dy = edges[i + 1] - cy
    const x = c * dx - s * dy + cx
    const y = s * dx + c * dy + cy
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
