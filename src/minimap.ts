import type { CandidateResult, MinimapData } from './types'

export function drawMinimap(canvas: HTMLCanvasElement, data: MinimapData): void {
  const { raster, candidates } = data
  canvas.width = raster.width
  canvas.height = raster.height

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const image = ctx.createImageData(raster.width, raster.height)
  for (let row = 0; row < raster.height; row++) {
    for (let col = 0; col < raster.width; col++) {
      const idx = row * raster.width + col
      const offset = idx * 4
      if (raster.roadMask[idx] === 1) {
        image.data[offset] = 240
        image.data[offset + 1] = 192
        image.data[offset + 2] = 64
      } else {
        image.data[offset] = 58
        image.data[offset + 1] = 110
        image.data[offset + 2] = 74
      }
      image.data[offset + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)

  for (const candidate of candidates) {
    const style = candidate.accepted ? '#dff8ff' : colorForReason(candidate)
    drawDot(ctx, candidate.center.col, candidate.center.row, style, candidate.accepted ? 2 : 1.2)
  }
}

function colorForReason(candidate: CandidateResult): string {
  if (candidate.reason === 'road') return '#1f3c27'
  if (candidate.reason === 'spacing') return '#4f6673'
  return '#dff8ff'
}

function drawDot(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  fill: string,
  radius: number
): void {
  ctx.beginPath()
  ctx.fillStyle = fill
  ctx.arc(col + 0.5, row + 0.5, radius, 0, Math.PI * 2)
  ctx.fill()
}
