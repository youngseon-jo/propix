export type Box = { x: number; y: number; w: number; h: number }

/** size×size 캔버스에 원본(누끼) 이미지를 (ox, oy) 위치에 그리면 된다. */
export type Layout = { size: number; ox: number; oy: number }

/** 알파값이 threshold보다 큰 픽셀을 모두 감싸는 사각형. 피사체가 없으면 null. */
export function findBounds(rgba: Uint8ClampedArray, width: number, height: number, threshold = 10): Box | null {
  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > threshold) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

/** 전체 모드: 피사체 상자를 정사각형 가운데에 둔다. padding은 한 변 대비 여백 비율(0~0.45). */
export function squareLayout(box: Box, padding: number): Layout {
  const p = Math.min(Math.max(padding, 0), 0.45)
  const size = Math.ceil(Math.max(box.w, box.h) / (1 - 2 * p))
  return { size, ox: (size - box.w) / 2 - box.x, oy: (size - box.h) / 2 - box.y }
}

/**
 * 얼굴 모드(얼빡): 얼굴 상자가 한 변의 fill 비율을 차지하게 자른다.
 * 감지 상자는 눈썹~턱이라 중심을 얼굴 높이의 5%만큼 올려 이마·머리카락을 조금 더 넣는다.
 */
export function faceLayout(face: Box, fill: number): Layout {
  const f = Math.min(Math.max(fill, 0.2), 1.5)
  const size = Math.ceil(Math.max(face.w, face.h) / f)
  const cx = face.x + face.w / 2
  const cy = face.y + face.h / 2 - face.h * 0.05
  return { size, ox: size / 2 - cx, oy: size / 2 - cy }
}

/** 사진 속 사람을 왼쪽부터 정렬하고, 가장 큰 얼굴의 위치를 기본 선택으로 돌려준다. */
export function orderFaces(faces: Box[]): { faces: Box[]; largest: number } {
  const sorted = [...faces].sort((a, b) => a.x + a.w / 2 - (b.x + b.w / 2))
  const largest = sorted.reduce((best, f, i) => (f.w * f.h > sorted[best].w * sorted[best].h ? i : best), 0)
  return { faces: sorted, largest }
}

export const MIN_FACE_OUTPUT = 500

/** 저장 한 변 길이(px): 얼굴 모드는 500보다 작은 컷만 500으로 키우고, 나머지는 자른 크기 그대로(원본 해상도). */
export function outputSize(cropSize: number, face: boolean): number {
  const size = Math.round(cropSize)
  return face ? Math.max(size, MIN_FACE_OUTPUT) : size
}
