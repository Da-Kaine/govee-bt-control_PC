// MockStrip: same surface as Strip (turnOn/turnOff/keepAlive/setScene/setMusic/setColor/
// setSegment/setSegments/setBrightness/runStringCommand/consumeSegData/stopSync) but sends
// commands to a log file (via the main process, --mocklog=<path>) instead of a GATT
// characteristic. Used in sandbox guests, which have no Bluetooth radio, so every UI option
// can be exercised and the command stream verified as text. The command strings are built by
// the same algorithms as Strip.js, so what lands in the log is what a real strip would receive.

const sleep = function (ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

const log = (line) => {
    try {
        window.ipcRenderer.send('mockLog', line);
    } catch (e) {
        console.log('[MockStrip] log failed', e);
    }
};

class MockStrip {
    constructor(device) {
        this.device = device;
        this.colorMode = false;
        this.polling = false;
        this.lastColorCommand = null;
        this.currentColor = null;
        this.syncMode = false;
        this.segmentDuration = 0;
        this.count = 0;
        this.ready = true;
        this.readyPromise = Promise.resolve(true);
        log(`[MOCK] connect ${device.name} ${device.id} - gatt.connect -> mock ok`);
        log(`[MOCK] getPrimaryService 00010203-0405-0607-0809-0a0b0c0d1910 ok`);
        log(`[MOCK] getCharacteristic 00010203-0405-0607-0809-0a0b0c0d2b11 ok`);
    }
    async turnOn() {
        this.colorMode = false;
        log(`[MOCK] writeValue turnOn ${commands.turnOn}`);
    }
    async turnOff() {
        this.colorMode = false;
        log(`[MOCK] writeValue turnOff ${commands.turnOff}`);
    }
    async keepAlive() {
        log(`[MOCK] writeValueWithoutResponse keepAlive ${commands.keepAlive}`);
    }
    async setMusic(command) {
        this.colorMode = false;
        await this.runStringCommand('a3000102413207ff0000ff7f00ffff0000ff0054');
        await this.runStringCommand('a3ff0000ff00ffff8b00ff0300610000000000b5');
        await this.runStringCommand(commands[command]);
    }
    async setColorMode() {
        if (this.colorMode) return;
        await this.runStringCommand('3305150100000000000000000000000000000022');
        this.colorMode = true;
    }
    async setSegments(segData) {
        for (let segNum in segData) {
            let color = segData[segNum];
            await this.setSegment(segNum, color);
        }
    }
    async setScene(command) {
        this.colorMode = false;
        await this.runStringCommand(commands[command]);
    }
    async setSegment(segNum, color) {
        await this.setColorMode();
        let segCode = segmentsMap[segNum];
        color = color.slice(1);
        let hexBytes = `33051501${color}0000000000${segCode}0000000000`;
        hexBytes += this.getChecksum(hexBytes);
        await this.runStringCommand(hexBytes);
        return hexBytes;
    }
    async setBrightness(value) {
        let eightbit = Math.floor(value / 100 * 100);
        let hex = eightbit.toString(16).padStart(2, '0');
        let hexBytes = `3304${hex}00000000000000000000000000000000`;
        hexBytes += this.getChecksum(hexBytes);
        await this.runStringCommand(hexBytes);
        return hexBytes;
    }
    async setColor(hexColor) {
        await this.setColorMode();
        this.lastColorCommand = hexColor;
        if (this.polling) return;
        while (this.lastColorCommand !== this.currentColor || this.currentColor == null) {
            this.polling = true;
            this.currentColor = this.lastColorCommand;
            let c = hexColor.slice(1);
            let hexBytes = `33051501${c}0000000000ff7f0000000000`;
            hexBytes += this.getChecksum(hexBytes);
            await this.runStringCommand(hexBytes);
        }
        this.polling = false;
    }
    stopSync() {
        this.syncMode = false;
        log('[MOCK] stopSync');
    }
    async disconnect() {
        this.syncMode = false;
        this.disconnected = true;
        log('[MOCK] disconnect');
    }
    async consumeSegData() {
        let cap = window.cap;
        this.syncMode = true;
        log('[MOCK] consumeSegData loop start');
        while (this.syncMode) {
            try {
                let start = Date.now();
                await this.setSegments(cap.segData);
                this.segmentDuration = Date.now() - start;
            } catch (ex) {
                console.warn(ex);
                log(`[MOCK] consumeSegData error ${ex}`);
            }
            await sleep(500);
        }
    }
    getChecksum(bytes) {
        let numChunks = bytes.length / 2;
        let xor = '00';
        for (let i = 0; i < numChunks; i++) {
            let chunk = bytes.slice(i * 2, (i + 1) * 2);
            const buf1 = Buffer.from(xor, 'hex');
            const buf2 = Buffer.from(chunk, 'hex');
            const bufResult = buf1.map((b, i) => b ^ buf2[i]);
            xor = bufResult.toString('hex');
        }
        return xor;
    }
    async runStringCommand(string) {
        if (this.disconnected) return
        this.count++;
        log(`[MOCK] writeValueWithoutResponse #${this.count} ${string}`);
        await sleep(30);
    }
}

let segmentsMap = {
    1: '0100', 2: '0200', 3: '0400', 4: '0800',
    5: '1000', 6: '2000', 7: '4000', 8: '8000',
    9: '0001', 10: '0002', 11: '0004', 12: '0008',
    13: '0010', 14: '0020', 15: '0040',
};

let commands = {
    turnOn: '3301010000000000000000000000000000000033',
    turnOff: '3301000000000000000000000000000000000032',
    keepAlive: 'aa010000000000000000000000000000000000ab',
    energetic: '3305130563000000000000000000000000000043',
    spectrum: '3305130463000000000000000000000000000042',
    rythm: '3305130363000000000000000000000000000045',
    separation: '3305133263000000000000000000000000000074',
    rolling: '3305130663000000000000000000000000000040',
    sunrise: '3305040000000000000000000000000000000032',
    sunset: '3305040100000000000000000000000000000033',
    movie: '3305040400000000000000000000000000000036',
    dating: '3305040500000000000000000000000000000037',
    romantic: '3305040700000000000000000000000000000035',
    blinking: '330504080000000000000000000000000000003a',
    candlelight: '330504090000000000000000000000000000003b',
    snowflake: '3305040f0000000000000000000000000000003d',
    rainbow: '3305041600000000000000000000000000000024',
};

export default MockStrip;
