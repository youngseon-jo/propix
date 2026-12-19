import { describe, expect, it } from 'vitest'
import { findBounds } from './square'
import { estimateCorrection, estimateTilt, rotatedBounds, rowEdges, warpEdges, warpWidth, warpX } from './tilt'

/** 회색 바탕에 angle도(시계 방향 +) 돌린 어두운 사각형. 4×4 슈퍼샘플링으로 가장자리를 부드럽게. */
function rotatedRect(size: number, angle: number, alphaOnly = false) {
  const rgba = new Uint8ClampedArray(size * size * 4)
  const t = (-angle * Math.PI) / 180 // 화면 점을 거꾸로 돌려 사각형 안인지 본다
  const c = Math.cos(t), s = Math.sin(t), mid = size / 2
  const halfW = size * 0.22, halfH = size * 0.3
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inside = 0
      for (let sy = 0; sy < 4; sy++)
        for (let sx = 0; sx < 4; sx++) {
          const dx = x + (sx + 0.5) / 4 - mid, dy = y + (sy + 0.5) / 4 - mid
          const u = c * dx - s * dy, v = s * dx + c * dy
          if (Math.abs(u) < halfW && Math.abs(v) < halfH) inside++
        }
      const k = inside / 16
      const i = (y * size + x) * 4
      const v = alphaOnly ? 0 : 200 - 150 * k
      rgba[i] = rgba[i + 1] = rgba[i + 2] = v
      rgba[i + 3] = alphaOnly ? (k > 0.5 ? 255 : 0) : 255
    }
  }
  return rgba
}

describe('estimateTilt', () => {
  it('시계 방향으로 3도 기운 사각형', () => {
    expect(estimateTilt(rotatedRect(160, 3), 160, 160)).toBeCloseTo(3, 0)
  })
  it('반시계 방향으로 2도 기운 사각형', () => {
    expect(estimateTilt(rotatedRect(160, -2), 160, 160)).toBeCloseTo(-2, 0)
  })
  it('반듯한 사각형은 0', () => {
    expect(estimateTilt(rotatedRect(160, 0), 160, 160)).toBe(0)
  })
  it('무늬가 없으면 null', () => {
    expect(estimateTilt(new Uint8ClampedArray(40 * 40 * 4).fill(128), 40, 40)).toBeNull()
  })
})

describe('rotatedBounds', () => {
  it('0도면 findBounds와 같다', () => {
    const a = rotatedRect(80, 5, true)
    expect(rotatedBounds(rowEdges(a, 80, 80), 0, 40, 40)).toEqual(findBounds(a, 80, 80))
  })
  it('기운 사각형을 바로 돌리면 상자가 줄어 원래 크기에 가까워진다', () => {
    const a = rotatedRect(120, 6, true)
    const edges = rowEdges(a, 120, 120)
    const tilted = rotatedBounds(edges, 0, 60, 60)
    const fixed = rotatedBounds(edges, -6, 60, 60)
    expect(fixed.w).toBeLessThan(tilted.w)
    expect(fixed.w).toBeCloseTo(120 * 0.44, -1)
    expect(fixed.h).toBeCloseTo(120 * 0.6, -1)
  })
})

/** 비스듬히 찍힌 사각형: warpX로 펴고 angle만큼 돌리면 반듯한 사각형이 되는 이미지. */
function skewedRect(size: number, keystone: number, angle: number) {
  const rgba = new Uint8ClampedArray(size * size * 4)
  const t = (angle * Math.PI) / 180
  const c = Math.cos(t), s = Math.sin(t)
  const wide = warpWidth(size, keystone)
  const halfW = size * 0.22, halfH = size * 0.3
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inside = 0
      for (let sy = 0; sy < 4; sy++)
        for (let sx = 0; sx < 4; sx++) {
          const px = x + (sx + 0.5) / 4, py = y + (sy + 0.5) / 4
          const dx = warpX(px, py, keystone, size, size) - wide / 2, dy = py - size / 2
          const u = c * dx - s * dy, v = s * dx + c * dy
          if (Math.abs(u) < halfW && Math.abs(v) < halfH) inside++
        }
      const i = (y * size + x) * 4
      rgba[i] = rgba[i + 1] = rgba[i + 2] = 200 - (150 * inside) / 16
      rgba[i + 3] = 255
    }
  }
  return rgba
}

describe('estimateCorrection', () => {
  it('반듯한 사각형은 보정 없음', () => {
    expect(estimateCorrection(rotatedRect(160, 0), 160, 160)).toEqual({ angle: 0, keystone: 0 })
  })
  it('기운 사각형은 회전만', () => {
    const r = estimateCorrection(rotatedRect(160, 3), 160, 160)!
    expect(r.angle).toBeCloseTo(-3, 0)
    expect(r.keystone).toBe(0)
  })
  it('사다리꼴을 찾아 편다', () => {
    const r = estimateCorrection(skewedRect(200, 0.12, 0), 200, 200)!
    expect(r.keystone).toBeCloseTo(0.12, 1)
    expect(Math.abs(r.angle)).toBeLessThan(0.5)
  })
  it('사다리꼴과 회전을 함께 찾는다', () => {
    const r = estimateCorrection(skewedRect(200, -0.1, 2), 200, 200)!
    expect(r.keystone).toBeCloseTo(-0.1, 1)
    expect(r.angle).toBeCloseTo(2, 0)
  })
  it('무늬가 없으면 null', () => {
    expect(estimateCorrection(new Uint8ClampedArray(40 * 40 * 4).fill(128), 40, 40)).toBeNull()
  })
})

describe('warpEdges', () => {
  it('0이면 가로 위치가 그대로', () => {
    const e = new Float32Array([10, 0, 30, 40])
    expect([...warpEdges(e, 0, 40, 40)]).toEqual([10, 0, 30, 40])
  })
  it('가운데 행은 그대로, 아래 행은 keystone>0이면 넓어진다', () => {
    const e = warpEdges(new Float32Array([0, 50, 0, 100]), 0.2, 100, 100)
    expect(e[0]).toBeCloseTo(5) // 펴진 캔버스가 110px이라 5px 밀린다
    expect(e[2]).toBeCloseTo(55 - 50 * 1.1)
  })
})
