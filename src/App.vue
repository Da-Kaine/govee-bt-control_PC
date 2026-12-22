<template>
  <div class="container mt-4">
    <h1 class="text-center rainbow rainbow_text_animated">govee-bt-control_PC</h1>

    <div class="help">
      <p>This software has been tested on H619E, your mileage may vary. This is not the offical control software and is no way associated with Govee. This software is provided as is with no gurantees and using it may void your warranty, please proceed with caution.
         <ul>
            <li>This software requires bluetooth connectivity and your PC should be in close range with the strip controller.</li>
            <li>Click scan to connect to your LED strip.</li>
            <li>Note that the LED strip controller can only connect to one device via Bluetooth. You may have to turn off bluetooth on your phone so as to disconnect you phone from the led controller and make the controller discoverable on PC.</li>
         </ul>
         <button @click="openHelp" class="float-end btn btn-dark">Help</button>
      </p>
    </div>
    <LastDeviceBar
      :last-device="lastDevice"
      :auto-connect="autoConnect"
      :hide-unsupported="hideUnsupported"
      :hidden-count="shownHiddenCount"
      :show-hidden="showHidden"
      :connected="connected"
      @connect-last="connectLast"
      @set-auto-connect="setAutoConnect"
      @set-hide-unsupported="setHideUnsupported"
      @toggle-show-hidden="toggleShowHidden"
    />

    <button @click="scan" class="btn btn-danger">SCAN</button>
    <table class="table">
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Name</th>
          <th scope="col">Id</th>
          <th scope="col">Last</th>
          <th scope="col">Connect</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(device, index) in visibleRows"
          :key="index"
          :class="{ 'revealed-hidden-row': device.hiddenRevealed }"
        >
          <th scope="row">{{ index + 1 }}</th>
          <td>{{ device.deviceName }}</td>
          <td>{{ device.deviceId }}</td>
          <td>
            <span v-if="device.isLast" class="badge bg-success">LAST</span>
            <span v-if="device.hiddenRevealed" class="badge bg-secondary">revealed</span>
          </td>
          <td>
            <button class="btn btn-primary" :class="{disabled:connected}" @click="connect(device)">
              Connect
            </button>
          </td>
        </tr>
      </tbody>
    </table>

    <LightControls v-if="strip" :strip="strip"></LightControls>
    <LightSync v-if="strip" :strip="strip"></LightSync>
  </div>
</template>

<script>
import LightControls from "./components/LightControls.vue";
import LightSync from "./components/LightSync.vue";
import LastDeviceBar from "./components/LastDeviceBar.vue";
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
    LastDeviceBar,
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
    };
  },
  computed: {
    visibleRows() {
      return visibleRowsFor(this.devices, this.lastDevice, this.hideUnsupported, this.showHidden);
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
      if (this.connected) return;
      state.device = device;
      this.connected = true;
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
        return;
      }
      if (ipcRenderer) ipcRenderer.send("deviceSelected", device.deviceId);
      // this.chooseDeviceCallback(device.deviceId);
    },
    async refreshLastDevice() {
      // The main process owns persistence and the `uses` counter, so read the
      // record back after each connect instead of mirroring the write here.
      if (!ipcRenderer) return;
      const record = await ipcRenderer.invoke("getLastDevice");
      if (record && record.deviceId) this.lastDevice = record;
    },
    requestDeviceOptions() {
      return {
        optionalServices: OPTIONAL_SERVICES,
        acceptAllDevices: true,
      };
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
        return device;
      } catch (error) {
        this.logRejection(prefix, error);
        return null;
      }
    },
    async scan() {
      const isMock = ipcRenderer ? await ipcRenderer.invoke("isMock") : false;
      if (isMock) {
        this.devices = MOCK_DEVICES.map((device) => ({ ...device }));
        return;
      }
      // F2: the scan opens the chooser, so arm the one-shot flag when
      // auto-connect is on; the main process then picks the remembered device.
      if (this.autoConnect && ipcRenderer) ipcRenderer.send("armAutoConnect");
      await this.runRequestDevice("SCAN");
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
    // F1 + F4 settings load before the first scan, so the bar shows the
    // remembered device and the table filter matches the persisted flags.
    const record = await ipcRenderer.invoke("getLastDevice");
    if (record && record.deviceId) this.lastDevice = record;
    const settings = await ipcRenderer.invoke("getScanSettings");
    this.applyScanSettings(settings);
  },
};
</script>

<style>
.color-box {
  display: inline-block;
  height: 30px;
  width: 30px;
}

.revealed-hidden-row {
  opacity: 0.7;
}

.revealed-hidden-row td {
  font-style: italic;
}

.rainbow {
  text-align: center;
}
.rainbow_text_animated {
  background: linear-gradient(
    to right,
    #6666ff,
    #0099ff,
    #00ff00,
    #ff3399,
    #6666ff
  );
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: rainbow_animation 3s ease-in-out infinite;
  background-size: 400% 100%;
}

@keyframes rainbow_animation {
  0%,
  100% {
    background-position: 0 0;
  }

  50% {
    background-position: 100% 0;
  }
}
</style>
