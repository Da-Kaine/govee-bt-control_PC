<template>
  <div class="card mt-3 mb-3">
    <h5 class="card-header bg-dark text-white d-flex justify-content-between align-items-center">
      <div
        class="collapsed d-block cursor-pointer flex-grow-1"
        data-bs-toggle="collapse"
        data-bs-target="#collapse-collapsed"
        id="heading-collapsed"
      >
        Video Sync Controls
      </div>
      <span class="badge" :class="strip.syncMode ? 'bg-danger' : 'bg-secondary'">
        {{ strip.syncMode ? 'Sync Active' : 'Inactive' }}
      </span>
    </h5>
    <div
      id="collapse-collapsed"
      class="collapse show"
      aria-labelledby="heading-collapsed"
    >
      <div class="card-body">
        <video class="float-end" src=""></video>
        <div class="m-3">
          <p>Use this to identify strip segments</p>
          <div class="btn-group" role="group" aria-label="Scenes">
            <button
              v-for="(segment, index) in segments"
              :key="index"
              @click="toggleSegment(segment)"
              type="button"
              class="btn btn-secondary"
            >
              {{ segment }}
            </button>
          </div>
        </div>

        <select class="m-3" v-model="screenId">
          <option value="null">Select Screen</option>
          <option v-for="screen in screens" :key="screen.id" :value="screen.id">
            {{ screen.name }}
          </option>
        </select>
        <button
          v-if="!strip.syncMode"
          @click="syncColors"
          class="btn btn-primary"
          :disabled="!segCheck.ok"
        >
          Sync Colors
        </button>
        <span
          v-if="!strip.syncMode && !segCheck.ok"
          class="small segment-problems ms-2 d-inline-block"
        >
          {{ segCheck.problems[0] }}
        </span>
        <button v-if="strip.syncMode" @click="stopSync" class="btn btn-danger">
          Stop Sync
        </button>

        <p>Here is a preview of the averaged colors</p>
        <div id="color-viewer" class="m-2">
          <small>Click sync to see preview</small>
        </div>

        <div class="sync">
          <p>
            Segments format: 1,2,3,4
            <span class="badge bg-success">{{ segCheck.count }} segments mapped</span>
          </p>
          <div class="row g-3 align-items-center mb-2">
            <div class="col-2">
              <label for="top-segments" class="col-form-label fw-bold">Top</label>
            </div>
            <div class="col-auto">
              <input
                type="text"
                id="top-segments"
                v-model="top"
                class="form-control form-control-sm"
                aria-describedby="topHelp"
              />
            </div>
            <div class="col-auto">
              <span id="topHelp" class="form-text small">
                Left to right
              </span>
            </div>
          </div>

          <div class="row g-3 align-items-center mb-2">
            <div class="col-2">
              <label for="bottom-segments" class="col-form-label fw-bold">Bottom</label>
            </div>
            <div class="col-auto">
              <input
                type="text"
                id="bottom-segments"
                v-model="bottom"
                class="form-control form-control-sm"
                aria-describedby="bottomHelp"
              />
            </div>
            <div class="col-auto">
              <span id="bottomHelp" class="form-text small">
                Left to right
              </span>
            </div>
          </div>

          <div class="row g-3 align-items-center mb-2">
            <div class="col-2">
              <label for="left-segments" class="col-form-label fw-bold">Left</label>
            </div>
            <div class="col-auto">
              <input
                type="text"
                id="left-segments"
                v-model="left"
                class="form-control form-control-sm"
                aria-describedby="leftHelp"
              />
            </div>
            <div class="col-auto">
              <span id="leftHelp" class="form-text small">
                Top to bottom
              </span>
            </div>
          </div>

          <div class="row g-3 align-items-center mb-3">
            <div class="col-2">
              <label for="right-segments" class="col-form-label fw-bold">Right</label>
            </div>
            <div class="col-auto">
              <input
                type="text"
                id="right-segments"
                v-model="right"
                class="form-control form-control-sm"
                aria-describedby="rightHelp"
              />
            </div>
            <div class="col-auto">
              <span id="rightHelp" class="form-text small">
                Top to bottom
              </span>
            </div>
          </div>

          <button class="btn btn-primary" @click="save">Save</button>

          <div id="segment-status" aria-live="polite" class="small mt-2">
            <template v-if="segmentStatus">
              <p v-if="segmentStatus.ok" class="segment-ok mb-1">
                {{ segmentStatus.count }} segments mapped
              </p>
              <ul v-if="segmentStatus.ok" class="segment-rows">
                <li>top: {{ segmentStatus.normalized.top }}</li>
                <li>bottom: {{ segmentStatus.normalized.bottom }}</li>
                <li>left: {{ segmentStatus.normalized.left }}</li>
                <li>right: {{ segmentStatus.normalized.right }}</li>
              </ul>
              <ul v-else class="segment-problems">
                <li v-for="p in segmentStatus.problems" :key="p">{{ p }}</li>
              </ul>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import Capture from "../models/Capture";

const isElectron = typeof window !== "undefined" && window.process && window.process.type;
const ipcRenderer = isElectron ? window.require("electron").ipcRenderer : null;

// === BEGIN PURE (scripts/harness-segments.cjs extracts this block verbatim) ===
// validateSegments({left,right,top,bottom}) -> {ok, problems, normalized, count} for the
// four Video Sync segment fields. Normalizes each field to "1,2,3" (trim, drop empty
// tokens) and reports empty fields, non-numeric tokens, numbers outside 1..15, and
// numbers claimed by two fields. Pure: no DOM, no localStorage, no electron, no time.
function validateSegments(fields) {
  const problems = [];
  const normalized = {};
  const owner = {};
  for (const name of ["left", "right", "top", "bottom"]) {
    const tokens = (fields[name] || "").split(",").map((t) => t.trim()).filter((t) => t);
    normalized[name] = tokens.join(",");
    if (!tokens.length) {
      problems.push(name + " is empty");
      continue;
    }
    for (const token of tokens) {
      if (!/^\d+$/.test(token)) {
        problems.push(name + ' has non-numeric segment "' + token + '"');
      } else {
        const n = parseInt(token, 10);
        if (n < 1 || n > 15) {
          problems.push(name + " has segment " + n + ", outside 1..15");
        } else if (owner[n] === undefined) {
          owner[n] = name;
        } else {
          problems.push("segment " + n + " is in both " + owner[n] + " and " + name);
        }
      }
    }
  }
  return {
    ok: problems.length === 0,
    problems: problems,
    normalized: normalized,
    count: Object.keys(owner).length,
  };
}
// === END PURE ===

export default {
  props: {
    strip: {
      type: Object,
      required: true,
    },
  },
  data: () => {
    return {
      segments: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      left: "",
      right: "",
      top: "",
      bottom: "",
      cap: null,
      screens: [],
      screenId: null,
      segmentStatus: null,
    };
  },
  computed: {
    segCheck() {
      return validateSegments({
        left: this.left,
        right: this.right,
        top: this.top,
        bottom: this.bottom,
      });
    },
  },
  methods: {
    async toggleSegment(segNum) {
      //set all to white
      await this.strip.setColor("#ffff00");
      await this.strip.setColor("#ffffff");
      //set segment to red
      await this.strip.setSegment(segNum, "#ff0000");
    },
    stopSync() {
      this.strip.stopSync();
      this.cap.stopStream();
      if (ipcRenderer) ipcRenderer.send("syncState", false);
    },

    // Tray click handler entry point: on = start the trigger, off = stop it.
    trayToggle(on) {
      if (!on) {
        if (this.cap) this.stopSync();
        return;
      }
      if (this.strip.syncMode) return;
      if (!this.screenId) {
        if (!this.screens.length) return;
        this.screenId = this.screens[0].id;
      }
      this.syncColors();
    },

    async syncColors() {
      if (!this.segCheck.ok) return; // tray/IPC path has no button to disable
      this.cap = new Capture(this.screenId);
      window.cap = this.cap;
      this.updateSegments();
      if (ipcRenderer) ipcRenderer.send("syncState", true);

      await this.strip.consumeSegData();
    },
    updateSegments() {
      if (this.cap == null) return;
      const v = validateSegments({
        left: this.left,
        right: this.right,
        top: this.top,
        bottom: this.bottom,
      });
      this.cap.segments.left = v.normalized.left.split(",");
      this.cap.segments.top = v.normalized.top.split(",");
      this.cap.segments.right = v.normalized.right.split(",");
      this.cap.segments.bottom = v.normalized.bottom.split(",");
    },
    save() {
      const check = validateSegments({
        left: this.left,
        right: this.right,
        top: this.top,
        bottom: this.bottom,
      });
      this.segmentStatus = check;
      if (!check.ok) return;
      this.left = check.normalized.left;
      this.right = check.normalized.right;
      this.top = check.normalized.top;
      this.bottom = check.normalized.bottom;
      localStorage.setItem("segments", JSON.stringify(check.normalized));
      this.updateSegments();
    },
    loadSegments() {
      if (localStorage.getItem("segments")) {
        let segments = JSON.parse(localStorage.getItem("segments"));
        this.left = segments.left;
        this.right = segments.right;
        this.top = segments.top;
        this.bottom = segments.bottom;
      }
    },
    async getScreens() {
      const isElectron = typeof window !== "undefined" && window.process && window.process.type;
      if (isElectron) {
        try {
          const { desktopCapturer } = window.require("electron");
          this.screens = await desktopCapturer.getSources({
            types: ["screen"],
            thumbnailSize: { width: 150, height: 150 },
          });
        } catch (e) {
          console.error("Failed to get electron desktop sources", e);
        }
      } else {
        this.screens = [{ id: "web", name: "Browser Screen Capture" }];
        this.screenId = "web";
      }
    },
  },
  mounted() {
    this.loadSegments();
    this.getScreens();
    if (ipcRenderer) {
      ipcRenderer.on("tray-toggle", (event, on) => {
        this.trayToggle(on);
      });
    }
  },
};
</script>

<style scoped>
#heading-collapsed:hover {
  color: #2f5d43;
}
video {
  max-width: 200px;
}
.segment-ok {
  color: var(--sage-text);
  font-weight: 600;
}
.segment-rows {
  color: var(--paper-ink);
  margin: 0;
  padding-left: 1.1em;
}
.segment-problems {
  color: #b23c2e;
  margin: 0;
  padding-left: 1.1em;
}
</style>
