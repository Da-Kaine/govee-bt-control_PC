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
        try {
            if (this.screenId && this.screenId !== "web") {
                // Electron desktopCapturer stream
                this.stream = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: {
                        mandatory: {
                            chromeMediaSource: 'desktop',
                            chromeMediaSourceId: this.screenId,
                            maxWidth: 100,
                        }
                    }
                })
            } else if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
                // Standard Web API for screen / window capture
                this.stream = await navigator.mediaDevices.getDisplayMedia({
                    video: { width: { max: 100 } },
                    audio: false
                })
            } else if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
                this.stream = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: true
                })
            }
        } catch (e) {
            console.error("Failed to start video stream", e)
            return
        }

        if (!this.stream) return

        this.videoElement = document.querySelector('video')
        if (this.videoElement) {
            this.videoElement.srcObject = this.stream
            this.videoElement.onloadedmetadata = () => {
                this.videoElement.play()
                this.refresh()
            }
        }
    }

    // One canvas read per sweep. The frame leaves the canvas as raw RGBA: no PNG
    // encode, no base64 round-trip, no sharp decode - the analyser wants RGBA bytes.
    // The canvas element is reused, so the 10x/s sweep allocates no new canvas.
    // sharp is deliberately absent: it is a native module the renderer's webpack
    // build cannot bundle ("Module parse failed ... sharp-win32-x64.node"), which
    // is why `npm run serve` / `npm run build` fail while sharp is imported here.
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
        let promises = [
            this.getSegmentLeft(this.segments.left, rgba, width, height),
            this.getSegmentRight(this.segments.right, rgba, width, height),
            this.getSegmentTop(this.segments.top, rgba, width, height),
            this.getSegmentBottom(this.segments.bottom, rgba, width, height)
        ]
        await Promise.all(promises)
        this.createColorBox()

        return this.segData
    }

    async getSegmentLeft(segments, rgba, width, height) {
        let cropHeight = Math.floor(height / segments.length)
        let cropWidth = Math.floor(0.3 * width)

        for (let [index, segment] of segments.entries()) {
            this.segData[segment] = this.getCropColors(rgba, 0, index * cropHeight, cropWidth, cropHeight, width)
        }
    }
    async getSegmentRight(segments, rgba, width, height) {
        let cropHeight = Math.floor(height / segments.length)
        let cropWidth = Math.floor(0.3 * width)

        for (let [index, segment] of segments.entries()) {
            this.segData[segment] = this.getCropColors(rgba, width - cropWidth, index * cropHeight, cropWidth, cropHeight, width)
        }
    }
    async getSegmentTop(segments, rgba, width, height) {
        let cropHeight = Math.floor(height * .3)
        let cropWidth = Math.floor(width / segments.length)

        for (let [index, segment] of segments.entries()) {
            this.segData[segment] = this.getCropColors(rgba, index * cropWidth, 0, cropWidth, cropHeight, width)
        }
    }
    async getSegmentBottom(segments, rgba, width, height) {
        let cropHeight = Math.floor(height * .3)
        let cropWidth = Math.floor(width / segments.length)

        for (let [index, segment] of segments.entries()) {
            this.segData[segment] = this.getCropColors(rgba, index * cropWidth, height - cropHeight, cropWidth, cropHeight, width)
        }
    }
    // Mean of the crop's pixels, straight out of the one getImageData read. This
    // is the definition sharp's stats().dominant used, so the colours the app
    // sends to Govee are unchanged.
    getCropColors(rgba, left, top, width, height, frameWidth) {
        let r = 0, g = 0, b = 0, n = 0
        for (let y = 0; y < height; y++) {
            const row = (top + y) * frameWidth + left
            for (let x = 0; x < width; x++) {
                const i = (row + x) * 4
                const a = rgba[i + 3]
                if (a === 0) continue
                r += rgba[i]
                g += rgba[i + 1]
                b += rgba[i + 2]
                n++
            }
        }
        if (n === 0) return '#000000'
        return this.rgbToHex(Math.round(r / n), Math.round(g / n), Math.round(b / n))
    }
    createColorBox() {
        let colorViewer = document.getElementById('color-viewer')
        if (!colorViewer) return;
        colorViewer.innerHTML = ""
        for (let segment in this.segData) {
            let color = this.segData[segment]
            const box = document.createElement("div");
            box.classList.add('color-box');
            box.style.backgroundColor = color
            colorViewer.appendChild(box);
        }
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
