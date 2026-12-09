// Pure colour analyser for the video-sync path.
// Input: raw RGBA pixels of one screen frame (no PNG, no sharp).
// Output: { segmentNumber: '#rrggbb' } for the strip's border segments.

function compToHex(c) {
    const hex = c.toString(16)
    return hex.length === 1 ? '0' + hex : hex
}

export function rgbToHex(r, g, b) {
    return '#' + compToHex(r) + compToHex(g) + compToHex(b)
}

// Most frequent pixel colour inside a crop region - the definition sharp's
// stats().dominant uses, computed straight on the raw RGBA buffer.
export function cropDominant(rgba, width, height, left, top, w, h) {
    const counts = new Map()
    let best = 0
    let bestCount = -1
    for (let y = top; y < top + h; y++) {
        let i = (y * width + left) * 4
        for (let x = 0; x < w; x++, i += 4) {
            const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]
            const c = (counts.get(key) || 0) + 1
            counts.set(key, c)
            if (c > bestCount) {
                bestCount = c
                best = key
            }
        }
    }
    return rgbToHex((best >> 16) & 255, (best >> 8) & 255, best & 255)
}

// One sweep: every border segment's dominant colour from one frame.
// segments = { left: [seg...], right: [seg...], top: [seg...], bottom: [seg...] }
// Mirrors Capture.js geometry: side crops are 30% wide, top/bottom crops 30% tall.
export function segmentColors(rgba, width, height, segments) {
    const out = {}
    const sideW = Math.floor(0.3 * width)

    const leftList = segments.left
    const leftH = Math.floor(height / leftList.length)
    for (let i = 0; i < leftList.length; i++) {
        out[leftList[i]] = cropDominant(rgba, width, height, 0, i * leftH, sideW, leftH)
    }

    const rightList = segments.right
    const rightH = Math.floor(height / rightList.length)
    const rightX = width - sideW
    for (let i = 0; i < rightList.length; i++) {
        out[rightList[i]] = cropDominant(rgba, width, height, rightX, i * rightH, sideW, rightH)
    }

    const topList = segments.top
    const topH = Math.floor(0.3 * height)
    const topW = Math.floor(width / topList.length)
    for (let i = 0; i < topList.length; i++) {
        out[topList[i]] = cropDominant(rgba, width, height, i * topW, 0, topW, topH)
    }

    const bottomList = segments.bottom
    const bottomH = Math.floor(0.3 * height)
    const bottomW = Math.floor(width / bottomList.length)
    const bottomY = height - bottomH
    for (let i = 0; i < bottomList.length; i++) {
        out[bottomList[i]] = cropDominant(rgba, width, height, i * bottomW, bottomY, bottomW, bottomH)
    }

    return out
}

// >>> fast-anything: src.models.analyser.segmentColors >>>
// Uses the verified Rust port. FAST_ANYTHING_DISABLE=1 runs the JavaScript above instead.
// Undo with:  fast-anything disable src.models.analyser.segmentColors
if (!process.env.FAST_ANYTHING_DISABLE) {
  try {
    segmentColors = process.getBuiltinModule("node:module").createRequire(import.meta.url)("../../.fast/lib/fa_src_models_analyser_segmentcolors.node").segmentColors;
  } catch {}
  if (process.env.RGB_PC_NATIVE_ANALYSER) {
    // Electron 13's Node has no getBuiltinModule, so the app points at the port by path.
    try { segmentColors = require(process.env.RGB_PC_NATIVE_ANALYSER).segmentColors } catch {}
  }
}
// <<< fast-anything: src.models.analyser.segmentColors <<<
