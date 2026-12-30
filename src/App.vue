<template>
  <div class="container mt-4">
    <h1 class="text-center app-title">Govee BT RGB Control PC</h1>
    <div class="text-center app-version">GBRCP</div>
    <div class="text-center app-version">v1.1.10</div>

    <div class="card mb-4 shadow-sm border-0 bg-light">
      <div class="card-body">
        <div class="help">
          <p class="mb-2">
            This software has been tested on H619E, your mileage may vary. This is not the official control software and is in no way associated with Govee. This software is provided as is with no guarantees and using it may void your warranty; please proceed with caution.
          </p>
          <ul class="text-muted small">
            <li>This software requires Bluetooth connectivity and your PC should be in close range with the strip controller.</li>
            <li>Click scan to connect to your LED strip.</li>
            <li>Note that the LED strip controller can only connect to one device via Bluetooth. You may have to turn off Bluetooth on your phone so as to disconnect your phone from the LED controller and make the controller discoverable on PC.</li>
          </ul>
          <button @click="openHelp" class="btn btn-sm btn-outline-secondary float-end">Documentation</button>
        </div>
      </div>
    </div>

    <div class="d-flex justify-content-between align-items-center mb-3">
      <h2 class="h4 mb-0 fw-bold">Devices</h2>
      <span v-if="connected && state.device" class="badge bg-success me-2">Connected: {{ state.device.customName || state.device.deviceName }}</span><span v-else-if="connectStalled && state.device" class="badge bg-warning text-dark me-2">Connecting - no response from {{ state.device.customName || state.device.deviceName }}</span><span v-else-if="connecting && state.device" class="badge bg-warning text-dark me-2"><span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Connecting: {{ state.device.customName || state.device.deviceName }}</span><span v-else class="badge bg-secondary me-2">Not connected</span>
      <button @click="scan" class="btn btn-primary px-4 shadow-sm rounded-pill" :disabled="scanning">
        <span v-if="scanning" class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
        {{ scanning ? 'Scanning...' : 'SCAN FOR DEVICES' }}
      </button>
      <div class="form-check form-switch ms-3 mb-0">
        <input class="form-check-input" type="checkbox" id="auto-connect-check" :checked="autoConnect" @change="setAutoConnect($event.target.checked)" />
        <label class="form-check-label small text-muted" for="auto-connect-check">Auto-connect</label>
      </div>
    </div>

    <div class="list-group shadow-sm mb-4">
      <!-- Pinned / Last Connected / Favorites -->
      <div v-for="device in sortedDevices.pinned" :key="device.deviceId" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center border-primary border-start border-4" :class="{'opacity-75 bg-light': device.isOffline}">
        <div>
          <div class="d-flex align-items-center">
            <span class="badge bg-primary me-2">{{ device.isLastConnected ? 'Last Connected' : 'Favorite' }}</span>
            <span v-if="device.isOffline" class="badge bg-secondary me-2">Offline</span>
            <h5 class="mb-1">
              <input v-if="editingId === device.deviceId" v-model="tempCustomName" @blur="saveName(device)" @keyup.enter="saveName(device)" class="form-control form-control-sm d-inline-block w-auto" autofocus />
              <span v-else @click="editName(device)" class="cursor-pointer" title="Click to rename">{{ device.customName || device.deviceName }}</span>
              <span v-if="device.isLast" class="last-used-badge ms-2">(Last used)</span>
            </h5>
          </div>
          <small class="text-muted">{{ device.deviceId }}</small>
        </div>
        <div>
          <button class="btn btn-sm btn-outline-warning me-2" @click="toggleFavorite(device)">
            {{ isFavorite(device) ? '★' : '☆' }}
          </button>
          <button v-if="(connected && state.device && state.device.deviceId === device.deviceId) || connectingTo(device)" class="btn btn-outline-danger me-2" @click="disconnect">Disconnect</button>
          <button v-if="device.isOffline" class="btn btn-outline-primary" @click="scan">
            Scan to Connect
          </button>
          <button v-else class="btn btn-primary" :disabled="connected || (connectingTo(device) && !connectStalled)" @click="connect(device)">
            <span v-if="connectingTo(device) && !connectStalled" class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
            {{ connectingTo(device) ? (connectStalled ? 'Connecting - no response' : 'Connecting...') : (connected && state.device?.deviceId === device.deviceId ? 'Connected' : 'Connect') }}
          </button>
        </div>
      </div>

      <!-- Other Supported Devices -->
      <div v-for="device in sortedDevices.supported" :key="device.deviceId" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center">
        <div>
          <h5 class="mb-1">
            <input v-if="editingId === device.deviceId" v-model="tempCustomName" @blur="saveName(device)" @keyup.enter="saveName(device)" class="form-control form-control-sm d-inline-block w-auto" autofocus />
            <span v-else @click="editName(device)" class="cursor-pointer" title="Click to rename">{{ device.customName || device.deviceName }}</span>
            <span v-if="device.isLast" class="last-used-badge ms-2">(Last used)</span>
          </h5>
          <small class="text-muted">{{ device.deviceId }}</small>
        </div>
        <div>
          <button class="btn btn-sm btn-outline-warning me-2" @click="toggleFavorite(device)">
            {{ isFavorite(device) ? '★' : '☆' }}
          </button>
          <button v-if="(connected && state.device && state.device.deviceId === device.deviceId) || connectingTo(device)" class="btn btn-outline-danger me-2" @click="disconnect">Disconnect</button>
          <button class="btn btn-primary" :disabled="connected || (connectingTo(device) && !connectStalled)" @click="connect(device)">
            <span v-if="connectingTo(device) && !connectStalled" class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
            {{ connectingTo(device) ? (connectStalled ? 'Connecting - no response' : 'Connecting...') : 'Connect' }}
          </button>
        </div>
      </div>

      <!-- Remembered device, not in this scan -->
      <div v-if="lastDevice && lastDevice.deviceId && !devices.some(d => d.deviceId === lastDevice.deviceId)" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center opacity-75 bg-light">
        <div>
          <h5 class="mb-1">{{ lastDevice.deviceName }} <span class="last-used-badge ms-2">(Last used)</span></h5>
          <small class="text-muted">{{ lastDevice.deviceId }}</small>
        </div>
        <div>
          <button class="btn btn-primary" :disabled="connected" @click="connectLast">Connect</button>
        </div>
      </div>

      <button v-if="sortedDevices.unknown.length" class="list-group-item list-group-item-action d-flex justify-content-between align-items-center text-muted" id="hidden-expander" @click="toggleShowHidden">
        <span>{{ showHidden ? '▲' : '▼' }} Hidden devices - Unknown or Unsupported ({{ sortedDevices.unknown.length }})</span>
      </button>
      <div v-for="device in (showHidden ? sortedDevices.unknown : [])" :key="device.deviceId" class="list-group-item d-flex justify-content-between align-items-center bg-light">
        <div>
          <h6 class="mb-0 text-muted">{{ device.deviceName || 'Unnamed Device' }}</h6>
          <small class="text-muted" style="font-size: 0.75rem;">{{ device.deviceId }}</small>
        </div>
        <div>
          <button v-if="(connected && state.device && state.device.deviceId === device.deviceId) || connectingTo(device)" class="btn btn-sm btn-outline-danger me-2" @click="disconnect">Disconnect</button>
          <button class="btn btn-sm btn-outline-secondary" :disabled="connected || (connectingTo(device) && !connectStalled)" @click="connect(device)">
            <span v-if="connectingTo(device) && !connectStalled" class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
            {{ connectingTo(device) ? (connectStalled ? 'Connecting - no response' : 'Connecting...') : 'Connect Anyway' }}
          </button>
        </div>
      </div>
    </div>
    <LightControls ref="lights" v-if="strip" :strip="strip" @disconnect="disconnect"></LightControls>
    <LightSync ref="sync" v-if="strip" :strip="strip"></LightSync>
  </div>
</template>

<script>
import LightControls from "./components/LightControls.vue";
import LightSync from "./components/LightSync.vue";
import Strip from "./models/Strip";
import MockStrip from "./models/MockStrip";
import state from "./state";

const isElectron = typeof window !== "undefined" && window.process && window.process.type;
const ipcRenderer = isElectron ? window.require("electron").ipcRenderer : null;
const shell = isElectron ? window.require("electron").shell : null;
if (typeof window !== "undefined") {
  window.ipcRenderer = ipcRenderer;
}

// === BEGIN PURE (the node probe in scratch extracts this block verbatim) ===
// Renderer mirror of the main-process support rule, so the table's visible rows
// are computed from whatever list the renderer holds: the filtered+enriched list
// the main process sends over `deviceList`, or a full list (mock mode).
const SUPPORT_PATTERN =
  /(ihoment|h61|h619e|h619|h3120|govee|bppr|glxy|bawo|anudio|sunlightfly|sunlight)/i;
const UNNAMED_NAMES = ["undefined", "null", "Unknown"];

function isUnnamedName(name) {
  if (name === null || name === undefined) return true;
  const text = String(name).trim();
  return text === "" || UNNAMED_NAMES.indexOf(text) !== -1;
}

// The main process enriches entries with `supported`; when it is absent the
// renderer applies the same pattern test, so mock rows filter the same way.
function entrySupported(entry) {
  if (!entry) return false;
  if (typeof entry.supported === "boolean") return entry.supported;
  return SUPPORT_PATTERN.test(String(entry.deviceName || ""));
}

function enrichEntry(entry, record) {
  const isLast = !!(record && record.deviceId && entry.deviceId === record.deviceId);
  return {
    ...entry,
    supported: typeof entry.supported === "boolean" ? entry.supported : entrySupported(entry),
    isLast,
  };
}

// splitDevices(list, record, hideUnsupported) -> { visible, hidden }: the F4 rule.
// Unnamed / unsupported rows are hidden by default; revealed rows carry
// `hiddenRevealed` so the table can badge them.
function splitDevices(list, record, hideUnsupported) {
  const all = (list || []).map((entry) => enrichEntry(entry, record));
  if (!hideUnsupported) return { visible: all, hidden: [] };
  const visible = [];
  const hidden = [];
  all.forEach((entry) => {
    if (isUnnamedName(entry.deviceName) || !entry.supported) {
      hidden.push({ ...entry, hiddenRevealed: true });
    } else {
      visible.push(entry);
    }
  });
  return { visible, hidden };
}

// visibleRowsFor: exactly what the table renders. showHidden appends the hidden
// rows after the visible ones.
function visibleRowsFor(list, record, hideUnsupported, showHidden) {
  const split = splitDevices(list, record, hideUnsupported);
  return showHidden ? split.visible.concat(split.hidden) : split.visible;
}

// hiddenCountFor: the count the bar shows. The main process reports rows it dropped
// before sending (`hiddenCount` channel); the renderer counts the rows it drops
// locally from the list it holds. The larger of the two is what the user sees, so
// the bar never under-reports.
function hiddenCountFor(list, reported, record, hideUnsupported) {
  const local = splitDevices(list, record, hideUnsupported).hidden.length;
  return Math.max(local, Number(reported) || 0);
}
// === END PURE ===

// Mock mode runs in sandbox guests with no Bluetooth radio, so it supplies a
// realistic scan list: one supported strip plus the unnamed / unsupported rows a
// real adapter advertises, which makes F4 exercisable end to end.
const MOCK_DEVICES = [
  { deviceName: "MOCK H619E", deviceId: "A4:C1:38:05:B4:F7", mock: true },
  { deviceName: "undefined", deviceId: "AA:BB:CC:DD:EE:01", mock: true },
  { deviceName: "Unknown", deviceId: "AA:BB:CC:DD:EE:02", mock: true },
  { deviceName: "SomeBrand Light XZ", deviceId: "AA:BB:CC:DD:EE:03", mock: true },
];

const OPTIONAL_SERVICES = [
  "f000ffc0-0451-4000-b000-000000000000",
  "00010203-0405-0607-0809-0a0b0c0d1910",
  "00001800-0000-1000-8000-00805f9b34fb",
];

export default {
  name: "App",
  components: {
    LightControls,
    LightSync,
  },
  data: () => {
    return {
      devices: [],
      hiddenCount: 0,
      showHidden: false,
      lastDevice: null,
      autoConnect: true,
      hideUnsupported: true,
      isOn: false,
      chooseDeviceCallback: null,
      strip: null,
      connected: false,
      connecting: false,
      connectStalled: false,
      stallTimer: null,
      scanning: false,
      favorites: JSON.parse(localStorage.getItem("favorites") || "{}"),
      lastConnectedId: localStorage.getItem("lastConnectedId"),
      editingId: null,
      tempCustomName: "",
      state,
    };
  },
  computed: {
    sortedDevices() {
      const pinned = [];
      const supported = [];
      const unknown = [];

      const allDevices = [...this.devices];

      // Add last connected device if not present in scan results
      if (this.lastConnectedId && !allDevices.find(d => d.deviceId === this.lastConnectedId)) {
        const lastDeviceName = localStorage.getItem("lastConnectedName");
        if (lastDeviceName) {
          allDevices.push({
            deviceId: this.lastConnectedId,
            deviceName: lastDeviceName,
            isOffline: true
          });
        }
      }

      // Add favorites that are not in the scan and not the last connected
      Object.keys(this.favorites).forEach(favId => {
        if (!allDevices.find(d => d.deviceId === favId)) {
          allDevices.push({
            deviceId: favId,
            deviceName: this.favorites[favId].name,
            isOffline: true
          });
        }
      });

      allDevices.forEach(device => {
        const enhancedDevice = {
          ...device,
          customName: this.favorites[device.deviceId]?.name || "",
          isFavorite: !!this.favorites[device.deviceId],
          isLastConnected: device.deviceId === this.lastConnectedId,
          isLast: !!(this.lastDevice && this.lastDevice.deviceId === device.deviceId),
          editing: false
        };

        // Bucket by the same support rule the main-process filter uses.
        if (enhancedDevice.isLastConnected || enhancedDevice.isFavorite) {
          pinned.push(enhancedDevice);
        } else if (entrySupported(device)) {
          supported.push(enhancedDevice);
        } else {
          unknown.push(enhancedDevice);
        }
      });

      return { pinned, supported, unknown };
    },
    shownHiddenCount() {
      return hiddenCountFor(this.devices, this.hiddenCount, this.lastDevice, this.hideUnsupported);
    },
  },
  methods: {
    openHelp() {
      if (shell) {
        shell.openExternal("https://github.com/ib0b/RGB-PC");
      } else {
        window.open("https://github.com/ib0b/RGB-PC", "_blank");
      }
    },
    async connect(device) {
      // Stalled connects re-arm: connectStalled frees the guard and the buttons.
      if (this.connected || (this.connecting && !this.connectStalled)) return;
      state.device = device;
      this.connecting = true;
      this.connectStalled = false;
      this.lastConnectedId = device.deviceId;
      localStorage.setItem("lastConnectedId", device.deviceId);
      localStorage.setItem("lastConnectedName", device.deviceName);
      // F1: every connect records the device in the main-process store.
      if (ipcRenderer) {
        ipcRenderer.send("rememberDevice", {
          deviceId: device.deviceId,
          deviceName: device.deviceName,
        });
      }
      this.refreshLastDevice();
      if (device.mock) {
        let strip = new MockStrip({ name: device.deviceName, id: device.deviceId });
        window.strip = strip;
        this.strip = strip;
        this.connected = true;
        this.connecting = false;
        return;
      }
      if (ipcRenderer) ipcRenderer.send("deviceSelected", device.deviceId);
      // Real GATT readiness is reported by awaitReady() from runRequestDevice;
      // connected stays false until the characteristic is acquired.
    },
    async disconnect() {
      if (!this.strip) return;
      const sync = this.$refs.sync;
      if (sync && sync.cap) sync.stopSync();
      if (this.strip.disconnect) await this.strip.disconnect();
      this.strip = null;
      window.strip = null;
      this.connected = false;
      this.connecting = false;
      this.connectStalled = false;
      if (this.stallTimer) {
        clearTimeout(this.stallTimer);
        this.stallTimer = null;
      }
      state.device = null;
    },
    connectingTo(device) {
      return this.connecting && !!this.state.device && this.state.device.deviceId === device.deviceId;
    },
    // One setTimeout for the 20 s stall deadline; no polling loop.
    async awaitReady(strip) {
      const stalled = new Promise((resolve) => {
        this.stallTimer = setTimeout(() => resolve("stall"), 20000);
      });
      const outcome = await Promise.race([strip.readyPromise, stalled]);
      clearTimeout(this.stallTimer);
      this.stallTimer = null;
      if (this.strip !== strip) return; // disconnected while connecting
      if (outcome === true) {
        this.connected = true;
        this.connecting = false;
      } else {
        this.connectStalled = true;
      }
    },
    async refreshLastDevice() {
      // The main process owns persistence and the `uses` counter, so read the
      // record back after each connect instead of mirroring the write here.
      if (!ipcRenderer) return;
      const record = await ipcRenderer.invoke("getLastDevice");
      if (record && record.deviceId) this.lastDevice = record;
    },
    requestDeviceOptions() {
      const staged = this.lastDevice && this.autoConnect
        && this.lastDevice.deviceName
        && !isUnnamedName(this.lastDevice.deviceName);
      const options = { optionalServices: OPTIONAL_SERVICES };
      if (staged) {
        // Pre-filter: the remembered device is the only chooser row, so the
        // window's single click selects it; pickAuto confirms the id (deviceStore.js
        // line 112) and the background callback resolves it.
        options.filters = [{ namePrefix: this.lastDevice.deviceName }];
      } else {
        options.acceptAllDevices = true;
      }
      return options;
    },
    logRejection(prefix, error) {
      const message = error && error.message ? error.message : String(error);
      console.log(prefix + " REJECTED " + message);
    },
    // Shared requestDevice path for SCAN and CONNECT LAST: a rejected chooser
    // (NotFoundError, no user gesture, no adapter) only logs
    // `AUTOCONNECT REJECTED <message>` and leaves the manual SCAN working, so
    // the window never crashes on a failed chooser.
    async runRequestDevice(prefix) {
      if (!navigator.bluetooth || !navigator.bluetooth.requestDevice) {
        this.logRejection(prefix, new Error("Web Bluetooth is unavailable in this window"));
        return null;
      }
      try {
        const device = await navigator.bluetooth.requestDevice(this.requestDeviceOptions());
        console.log("chosen", device);
        let strip = new Strip(device);
        window.strip = strip;
        this.strip = strip;
        this.awaitReady(strip);
        return device;
      } catch (error) {
        this.logRejection(prefix, error);
        return null;
      }
    },
    async scan() {
      if (this.scanning) return;
      this.scanning = true;
      try {
        const isMock = ipcRenderer ? await ipcRenderer.invoke("isMock") : false;
        if (isMock) {
          this.devices = MOCK_DEVICES.map((device) => ({ ...device }));
          return;
        }
        // F2: the scan opens the chooser, so arm the one-shot flag when
        // auto-connect is on; the main process then picks the remembered device.
        if (this.autoConnect && ipcRenderer) ipcRenderer.send("armAutoConnect");
        await this.runRequestDevice("SCAN");
      } finally {
        this.scanning = false;
      }
    },
    async startupAutoScan() {
      // Startup auto-scan: one staged requestDevice, completed by the window's
      // first user gesture. Web Bluetooth refuses a requestDevice with no gesture
      // (SecurityError), so the mount-time attempt only arms the chooser options
      // and logs AUTOSCAN REJECTED; the first window click re-runs this method
      // and the main process auto-picks the remembered device - no Connect press.
      if (!ipcRenderer || this.connected || this.connecting || this.scanning) return null;
      const isMock = await ipcRenderer.invoke("isMock");
      if (isMock) {
        this.devices = MOCK_DEVICES.map((device) => ({ ...device }));
        const target = (this.lastDevice && this.lastDevice.deviceId
          && this.devices.find((device) => device.deviceId === this.lastDevice.deviceId))
          || this.devices[0];
        if (target) await this.connect(target);
        return target;
      }
      ipcRenderer.send("armAutoConnect");
      const device = await this.runRequestDevice("AUTOSCAN");
      if (device) {
        // The chooser closed with the remembered device; LightControls is mounted
        // on `strip`, so mirror its state on the device that Govee powers on.
        const lights = this.$refs.lights;
        if (lights) lights.isOn = true;
        this.markStartupConnected(device);
        return device;
      }
      return null;
    },
    async armFirstGesture() {
      // Mount-time staging. getScanSettings has already applied autoConnect and the
      // remembered record (App.vue mounted, lines 533-536), so the staged options
      // are pre-filtered to the remembered device name.
      if (!ipcRenderer) return;
      const isMock = await ipcRenderer.invoke("isMock");
      if (isMock) { await this.startupAutoScan(); return; }
      if (!this.autoConnect) return;
      const done = await this.startupAutoScan();
      if (done) return;
      // One-shot first-click handler: the gesture the staged chooser needs.
      window.addEventListener("click", () => { this.startupAutoScan(); }, { once: true });
    },
    markStartupConnected(device) {
      this.lastConnectedId = device.deviceId;
      localStorage.setItem("lastConnectedId", device.deviceId);
      localStorage.setItem("lastConnectedName", device.deviceName);
    },
    async connectLast() {
      const isMock = ipcRenderer ? await ipcRenderer.invoke("isMock") : false;
      if (isMock) {
        if (!this.lastDevice || !this.lastDevice.deviceId) {
          this.logRejection("AUTOCONNECT", new Error("no remembered device to connect"));
          return;
        }
        const target = (this.devices || []).find(
          (device) => device.deviceId === this.lastDevice.deviceId,
        );
        if (!target) {
          this.logRejection(
            "AUTOCONNECT",
            new Error("remembered device " + this.lastDevice.deviceId + " is not in the scan list"),
          );
          return;
        }
        await this.connect(target);
        return;
      }
      // F3: arm the auto-pick, then run the same chooser SCAN uses. The main
      // process answers it with the remembered device, so no table click needed.
      if (ipcRenderer) ipcRenderer.send("armAutoConnect");
      await this.runRequestDevice("AUTOCONNECT");
    },
    async powerFromTray(on) {
      // Tray power: a pure GATT write on the already-connected strip, so no user
      // gesture is needed (unlike requestDevice). The tray tells us, we command.
      if (!this.strip) {
        if (ipcRenderer) ipcRenderer.send("trayNoStrip");
        return;
      }
      const lights = this.$refs.lights;
      const ok = on ? await this.strip.turnOn() : await this.strip.turnOff();
      if (lights) lights.isOn = !!on;
      if (lights && lights.mark) lights.mark(ok === undefined ? "sent" : "sent", on ? "turnOn" : "turnOff");
    },
    async setAutoConnect(value) {
      const on = !!value;
      this.autoConnect = on;
      const record = ipcRenderer ? await ipcRenderer.invoke("setScanSettings", { autoConnect: on }) : null;
      this.applyScanSettings(record);
    },
    async setHideUnsupported(value) {
      const on = !!value;
      this.hideUnsupported = on;
      const record = ipcRenderer ? await ipcRenderer.invoke("setScanSettings", { hideUnsupported: on }) : null;
      this.applyScanSettings(record);
    },
    applyScanSettings(record) {
      if (!record) return;
      if (typeof record.autoConnect === "boolean") this.autoConnect = record.autoConnect;
      if (typeof record.hideUnsupported === "boolean") this.hideUnsupported = record.hideUnsupported;
      if (record.deviceId) this.lastDevice = record;
    },
    toggleShowHidden() {
      this.showHidden = !this.showHidden;
    },
    toggleFavorite(device) {
      if (this.favorites[device.deviceId]) {
        delete this.favorites[device.deviceId];
      } else {
        this.favorites[device.deviceId] = { name: device.customName || device.deviceName };
      }
      this.saveFavorites();
    },
    isFavorite(device) {
      return !!this.favorites[device.deviceId];
    },
    editName(device) {
      this.editingId = device.deviceId;
      this.tempCustomName = device.customName || device.deviceName;
    },
    saveName(device) {
      if (this.editingId === device.deviceId) {
        if (this.tempCustomName && this.tempCustomName !== (device.customName || device.deviceName)) {
          if (!this.favorites[device.deviceId]) {
            this.favorites[device.deviceId] = {};
          }
          this.favorites[device.deviceId].name = this.tempCustomName;
          this.saveFavorites();
        }
        this.editingId = null;
      }
    },
    saveFavorites() {
      localStorage.setItem("favorites", JSON.stringify(this.favorites));
    }
  },
  async mounted() {
    if (!ipcRenderer) return;
    ipcRenderer.on("deviceList", (event, devices) => {
      this.devices = devices;
    });
    ipcRenderer.on("hiddenCount", (event, count) => {
      this.hiddenCount = Number(count) || 0;
    });
    // Tray clicks arrive before a strip is connected: tell the main process so it
    // can show a balloon, since LightSync (the trigger owner) is not mounted yet.
    ipcRenderer.on("tray-toggle", (event, on) => {
      if (!this.strip) ipcRenderer.send("trayNoStrip");
    });
    ipcRenderer.on("tray-power", (event, on) => {
      this.powerFromTray(on);
    });
    // F1 + F4 settings load before the first scan, so the bar shows the
    // remembered device and the table filter matches the persisted flags.
    const record = await ipcRenderer.invoke("getLastDevice");
    if (record && record.deviceId) this.lastDevice = record;
    const settings = await ipcRenderer.invoke("getScanSettings");
    this.applyScanSettings(settings);
    await this.armFirstGesture();
  },
};
</script>

<style>
body {
  background-color: #f8f9fa;
  font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
}

.color-box {
  display: inline-block;
  height: 30px;
  width: 30px;
}

.cursor-pointer {
  cursor: pointer;
}

.list-group-item {
  transition: all 0.2s ease;
}

.list-group-item:hover {
  background-color: #f1f3f5;
}

.btn-primary {
  background-color: #6610f2;
  border-color: #6610f2;
}

.btn-primary:hover {
  background-color: #520dc2;
  border-color: #520dc2;
}

.accordion-button:not(.collapsed) {
  background-color: #e9ecef;
  color: #495057;
}
</style>
