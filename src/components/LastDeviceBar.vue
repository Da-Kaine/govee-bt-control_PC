<template>
  <div class="card last-device-bar mt-3 mb-3">
    <div class="card-body">
      <div class="d-flex align-items-center flex-wrap gap-2">
        <span class="badge bg-secondary">Last used</span>
        <template v-if="lastDevice && lastDevice.deviceId">
          <b>{{ lastDevice.deviceName }}</b>
          <code>{{ lastDevice.deviceId }}</code>
          <small class="text-muted">last used: {{ lastUsedLabel }}</small>
          <small class="text-muted">used {{ lastDevice.uses }} times</small>
          <button
            class="btn btn-success btn-sm"
            :class="{ disabled: connected }"
            @click="$emit('connect-last')"
          >
            CONNECT LAST
          </button>
        </template>
        <small v-else class="text-muted">
          No device remembered yet &mdash; scan and connect once, then this bar keeps it.
        </small>
      </div>

      <div class="d-flex align-items-center flex-wrap gap-3 mt-2">
        <label class="form-check form-check-inline mb-0">
          <input
            class="form-check-input"
            type="checkbox"
            id="auto-connect-check"
            :checked="autoConnect"
            @change="autoConnectChange"
          />
          <span class="form-check-label">Auto-connect to last device</span>
        </label>

        <label class="form-check form-check-inline mb-0">
          <input
            class="form-check-input"
            type="checkbox"
            id="hide-unsupported-check"
            :checked="hideUnsupported"
            @change="hideUnsupportedChange"
          />
          <span class="form-check-label">Hide unsupported / unnamed</span>
        </label>

        <button
          v-if="hiddenCount > 0"
          class="btn btn-link btn-sm"
          id="hidden-toggle"
          @click="$emit('toggle-show-hidden')"
        >
          {{ hiddenToggleLabel }}
        </button>
      </div>
    </div>
  </div>
</template>

<script>
// Presentational bar: every IPC call lives in App.vue (the repo keeps a single
// ipcRenderer owner), so this component only takes props and emits intents.

// === BEGIN PURE (the node probe in scratch extracts this block verbatim) ===
// formatLastUsed(record) -> display string for the last-used timestamp.
// A missing/blank record prints "never"; an unparseable stamp is echoed verbatim
// so a corrupt record never throws in the UI.
function formatLastUsed(record) {
  if (!record || !record.lastUsed) return "never";
  const stamp = String(record.lastUsed);
  const date = new Date(stamp);
  if (isNaN(date.getTime())) return stamp;
  return date.toLocaleString();
}

// hiddenLabel(hiddenCount, showHidden) -> the show/hide toggle text.
// Zero hidden devices means the toggle has nothing to say.
function hiddenLabel(hiddenCount, showHidden) {
  const n = Number(hiddenCount) || 0;
  if (n <= 0) return "";
  return showHidden ? "hide the " + n + " revealed devices" : "show " + n + " hidden";
}
// === END PURE ===

export default {
  name: "LastDeviceBar",
  props: {
    lastDevice: { type: Object, default: null },
    autoConnect: { type: Boolean, default: true },
    hideUnsupported: { type: Boolean, default: true },
    hiddenCount: { type: Number, default: 0 },
    showHidden: { type: Boolean, default: false },
    connected: { type: Boolean, default: false },
  },
  emits: ["connect-last", "set-auto-connect", "set-hide-unsupported", "toggle-show-hidden"],
  computed: {
    lastUsedLabel() {
      return formatLastUsed(this.lastDevice);
    },
    hiddenToggleLabel() {
      return hiddenLabel(this.hiddenCount, this.showHidden);
    },
  },
  methods: {
    autoConnectChange(event) {
      this.$emit("set-auto-connect", event.target.checked);
    },
    hideUnsupportedChange(event) {
      this.$emit("set-hide-unsupported", event.target.checked);
    },
  },
};
</script>

<style>
.last-device-bar code {
  background: #ffffff;
  color: #46614a;
  border: 1px solid #cddbd2;
  padding: 0 4px;
}
</style>
