const { desktopCapturer } = require('electron')
const sharp = require('sharp')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
class Capture {
    constructor(screenId) {
        this.screenshot = null
        this.screenPng = null
        this.stream = null
        this.screenId = screenId
        this.videoElement = null
        this.canvas = null
        this.segData = {}
        this.startVideoStream()
        this.segmentDuration = 0
        this.durations = []
        this.topCount = 0
        this.segments = {
            left: [5, 6, 7, 8],
            right: [12, 13, 14, 15].reverse(),
            top: [1, 2, 3, 4].reverse(),
            bottom: [9, 10, 11],
        }
        //time delay to calculate segment colors
    }
    async refresh() {
        // return
        while (this.stream) {
            let start = Date.now()
            await this.getSegmentColors()
            this.segmentDuration = Date.now() - start
            await sleep(100)
        }
    }
    stopStream() {
        console.log(`stopped stream`)
        if (this.stream) {
            this.stream.getTracks().forEach(function (track) {
                track.stop();
            });
            this.stream = null
        }
    }
    async startVideoStream() {
        if (this.stream != null) return
        this.stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
                mandatory: {
                    chromeMediaSource: 'desktop',
                    chromeMediaSourceId: this.screenId,
                    // minWidth: 1280,
                    maxWidth: 100,
                    // minHeight: 720,
                    // maxHeight: 1280
                }
            }
        })
        this.videoElement = document.querySelector('video')
        this.videoElement.srcObject = this.stream
        this.videoElement.onloadedmetadata = (e) => {
            this.videoElement.play()
            this.refresh()
        }

    }
    // One canvas read per sweep. The frame leaves the canvas as raw RGBA: no PNG
    // encode, no base64 round-trip, no sharp decode - the analyser wants RGBA bytes.
    // The canvas element is reused, so the 10x/s sweep allocates no new canvas.
    readVideoFrame() {
        const width = this.videoElement.videoWidth
        const height = this.videoElement.videoHeight
        if (!this.canvas) this.canvas = document.createElement('canvas')
        const canvas = this.canvas
        canvas.width = width
        canvas.height = height
        const canvasContext = canvas.getContext('2d')
        canvasContext.drawImage(this.videoElement, 0, 0)
        window.canvas = canvas
        return { rgba: canvasContext.getImageData(0, 0, width, height).data, width, height }
    }
    // One canvas read per sweep, one sharp view over the raw bytes: the frame is
    // decoded once instead of 15 times, and the canvas->PNG->base64 round-trip is
    // gone. Pixels are identical to the PNG path (PNG is lossless), so
    // stats().dominant keeps the definition the app shipped with.
    async getSegmentColors() {
        const { rgba, width, height } = this.readVideoFrame()
        const base = sharp(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), {
            raw: { width, height, channels: 4 }
        })
        let promises = [
            this.getSegmentLeft(this.segments.left, base, width, height),
            this.getSegmentRight(this.segments.right, base, width, height),
            this.getSegmentTop(this.segments.top, base, width, height),
            this.getSegmentBottom(this.segments.bottom, base, width, height)
        ]
        this.createColorBox()
        await Promise.all(promises)

        return this.segData
    }
    async getSegmentLeft(segments, base, width, height) {
        let cropHeight = Math.floor(height / segments.length)
        let cropWidth = Math.floor(0.3 * width)

        for (let [index, segment] of segments.entries()) {
            this.segData[segment] = await this.getCropColors(base, 0, index * cropHeight, cropWidth, cropHeight, width, height)
        }
    }
    async getSegmentRight(segments, base, width, height) {
        let cropHeight = Math.floor(height / segments.length)
        let cropWidth = Math.floor(0.3 * width)

        for (let [index, segment] of segments.entries()) {
            this.segData[segment] = await this.getCropColors(base, width - cropWidth, index * cropHeight, cropWidth, cropHeight, width, height)
        }
    }
    async getSegmentTop(segments, base, width, height) {
        let cropHeight = Math.floor(height * .3)
        let cropWidth = Math.floor(width / segments.length)

        for (let [index, segment] of segments.entries()) {
            this.segData[segment] = await this.getCropColors(base, index * cropWidth, 0, cropWidth, cropHeight, width, height)
        }
    }
    async getSegmentBottom(segments, base, width, height) {
        let cropHeight = Math.floor(height * .3)
        let cropWidth = Math.floor(width / segments.length)

        for (let [index, segment] of segments.entries()) {
            this.segData[segment] = await this.getCropColors(base, index * cropWidth, height - cropHeight, cropWidth, cropHeight, width, height)
        }
    }
    async getCropColors(base, left, top, width, height, frameWidth, frameHeight) {
        const crop = await base.clone().extract({ left, top, width, height }).raw().toBuffer()
        const { dominant } = await sharp(crop, { raw: { width, height, channels: 4 } }).stats()
        const { r, g, b } = dominant
        return this.rgbToHex(r, g, b)
    }
    createColorBox() {
        let colorViewer = document.getElementById('color-viewer')
        colorViewer.innerHTML = ""
        for (let segment in this.segData) {
            let color = this.segData[segment]
            const box = document.createElement("div");
            box.classList.add('color-box');
            box.style.backgroundColor = color
            colorViewer.appendChild(box);
        }
    }
    capture() {
        desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1080 } })
            .then(sources => {
                window.sources = sources
                for (const source of sources) {
                    this.screenshot = source.thumbnail.toDataURL()
                    this.screenSource = source
                    this.screenPng = source.thumbnail.toPNG()
                    document.getElementById('screenshot-image').src = this.screenshot // The image to display the screenshot

                }
            })
    }

    componentToHex(c) {
        var hex = c.toString(16);
        return hex.length == 1 ? "0" + hex : hex;
    }

    rgbToHex(r, g, b) {
        return "#" + this.componentToHex(r) + this.componentToHex(g) + this.componentToHex(b);
    }
}

export default Capture
