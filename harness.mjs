// Video-sync harness: runs the colour analyser over real screen frames,
// the way the app sweeps every 100 ms.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { segmentColors } from './src/models/analyser.mjs'

// Capture.js segment layout, with the reverse()s applied at construction
const SEGMENTS = {
    left: [5, 6, 7, 8],
    right: [15, 14, 13, 12],
    top: [4, 3, 2, 1],
    bottom: [9, 10, 11],
}

const W = 640
const H = 360
const SWEEPS = 40

async function loadFrames() {
    const files = readdirSync('frames').filter((f) => f.endsWith('.png')).sort()
    const frames = []
    for (const f of files) {
        const { data, info } = await sharp(join('frames', f))
            .resize(W, H, { fit: 'fill' })
            .removeAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true })
        frames.push({ rgba: new Uint8Array(data), width: info.width, height: info.height })
    }
    return frames
}

async function main() {
    const frames = await loadFrames()
    let last = null
    for (let sweep = 0; sweep < SWEEPS; sweep++) {
        const f = frames[sweep % frames.length]
        last = segmentColors(f.rgba, f.width, f.height, SEGMENTS)
    }
    console.log('segments painted:', JSON.stringify(last))
}

if (import.meta.main) main()
