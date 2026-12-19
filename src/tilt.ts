import type { Box } from './square'

const MAX_TILT = 10 // 이보다 크게 기운 건 일부러 찍은 구도로 보고 자동 보정하지 않는다
const BIN = 0.1 // 히스토그램 칸(도)

/**
 * 사진이 기운 각도(도, 시계 방향 +). 물건의 세로·가로 모서리 방향을 모아 가장 많은 각도를 고른다.
 * 곧은 모서리가 부족하면 null(동그랗거나 모양이 불규칙한 물건).
 * 바로잡으려면 -tilt만큼 돌린다.
 */
export function estimateTilt(rgba: Uint8ClampedArray, width: number, height: number): number | null {
  const gray = new Float32Array(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114
  const bins = new Float64Array(Math.round((2 * MAX_TILT) / BIN) + 1)
  let total = 0
  // 픽셀 하나의 기울기는 계단 모양 가장자리 때문에 0도로 쏠린다.
  // 8×8 칸마다 기울기를 모아(구조 텐서) 방향을 구하면 곧은 모서리의 각도가 정확해진다.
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
      const tilt = ((((deg + 45) % 90) + 90) % 90) - 45
      if (Math.abs(tilt) > MAX_TILT) continue
      const weight = Math.sqrt(energy) * coherence
      bins[Math.round((tilt + MAX_TILT) / BIN)] += weight
      total += weight
    }
  }
  if (!total) return null
  // ±0.5도 창으로 가장 몰린 곳을 찾고, 그 안의 가중 평균을 답으로 한다.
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
  if (bestMass / total < 0.2) return null // 한 방향으로 모이지 않으면 믿지 않는다
  let sum = 0, w = 0
  for (let j = Math.max(0, best - half); j <= Math.min(bins.length - 1, best + half); j++) {
    sum += bins[j] * (j * BIN - MAX_TILT)
    w += bins[j]
  }
  const tilt = sum / w
  return Math.abs(tilt) < 0.2 ? 0 : Math.round(tilt * 10) / 10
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
