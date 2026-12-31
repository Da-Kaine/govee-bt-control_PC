<template>
  <!-- create bootstrap card with -->
  <div class="card controls-card">
    <div class="card-body">
      <div class="d-flex justify-content-between align-items-center controls-head">
        <h5 class="card-title mb-0">
          Controls: <span class="text-primary">{{ strip.device.name }}</span>
        </h5>

        <div>
          <button v-if="!isOn" @click="turnOn" class="btn btn-primary shadow-sm">
            Turn On
          </button>
          <button v-if="isOn" @click="turnOff" class="btn btn-danger shadow-sm">
            Turn Off
          </button>
          <button @click="$emit('disconnect')" class="btn btn-outline-danger shadow-sm ms-2">Disconnect</button>
        </div>
      </div>

      <div class="row g-2 align-items-end color-row">
        <div class="col-md-6">
          <div class="form-group">
            <label class="form-label fw-bold section-label">Color</label>
            <div>
              <input type="input" class="color-picker" value="#FF0000" name="color" />
            </div>
          </div>
        </div>
        <div class="col-md-6">
          <div class="form-group">
            <label class="form-label fw-bold section-label">Brightness: {{ brightness }}%</label>
            <vue-slider @change="brightnessChange" v-model="brightness" :tooltip="'always'" />
          </div>
        </div>
      </div>

      <div class="status-line text-muted">Command status: {{ statusText }}</div>

      <div class="mode-block">
        <label class="form-label fw-bold d-block section-label">Music Modes</label>
        <div class="btn-group flex-nowrap mode-row" role="group" aria-label="Music Modes">
          <button
            v-for="(music, index) in musicColors"
            :key="index"
            @click="setMusic(music)"
            type="button"
            :class="activeMode === music ? 'btn btn-primary text-capitalize' : 'btn btn-outline-secondary text-capitalize'"
            :aria-pressed="activeMode === music ? 'true' : 'false'"
          >
            {{ music }}
          </button>
        </div>
      </div>

      <div class="mode-block">
        <label class="form-label fw-bold d-block section-label">Scenes</label>
        <div class="btn-group flex-nowrap mode-row" role="group" aria-label="Scenes">
          <button
            v-for="(scene, index) in scenes"
            :key="index"
            @click="setScene(scene)"
            type="button"
            :class="activeMode === scene ? 'btn btn-primary text-capitalize' : 'btn btn-outline-secondary text-capitalize'"
            :aria-pressed="activeMode === scene ? 'true' : 'false'"
          >
            {{ scene }}
          </button>
        </div>
      </div>
      <!-- custom commands -->

      <div class="row g-2 align-items-center command-row">
        <div class="col-4">
          <small>
            Send Custom Commands eg:
            <b> 3301000000000000000000000000000000000032 </b>(Turn Off)
          </small>
        </div>
        <div class="col-auto">
          <label for="inputPassword2" class="visually-hidden"
            >Custom Commad</label
          >
          <input
            type="text"
            v-model="customCommand"
            class="form-control"
            id="inputPassword2"
            style="width: 240px"
            placeholder="Hex Code Command"
          />
        </div>
        <div class="col-auto">
          <button @click="sendCustomCommand" class="btn btn-primary">
            Send Command
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import VueSlider from "vue-slider-component";
import { createPicker } from "../models/Picker.js";

// === BEGIN PURE (scripts/harness-modefeedback.cjs extracts this block verbatim) ===
// statusLabel(state, name) -> the text of the "Command status:" line.
// "idle" before any command; "sent <name>" after one resolves, "failed <name>" when it throws.
function statusLabel(state, name) {
  if (state === "sent") return "sent " + name;
  if (state === "failed") return "failed " + name;
  return "idle";
}
// === END PURE ===

export default {
  props: {
    strip: {
      type: Object,
      required: true,
    },
  },
  components: {
    VueSlider,
  },
  emits: ['disconnect'],
  data: () => {
    return {
      isOn: false,
      brightness: 100,
      activeMode: null,
      commandStatus: "idle",
      commandName: null,
      musicColors: ["energetic", "spectrum", "rythm", "separation", "rolling"],
      customCommand: "",
      scenes: [
        "sunrise",
        "sunset",
        "movie",
        "dating",
        "romantic",
        "blinking",
        "candlelight",
        "snowflake",
        "rainbow",
      ],
      picker: null,
    };
  },
  computed: {
    statusText() {
      return statusLabel(this.commandStatus, this.commandName);
    },
  },
  methods: {
    mark(state, name) {
      this.commandStatus = state;
      this.commandName = name;
    },
    async turnOn() {
      this.isOn = true;
      this.activeMode = null;
      try {
        await this.strip.turnOn();
        this.mark("sent", "turnOn");
      } catch (e) {
        this.mark("failed", "turnOn");
      }
    },
    async turnOff() {
      this.isOn = false;
      this.activeMode = null;
      try {
        await this.strip.turnOff();
        this.mark("sent", "turnOff");
      } catch (e) {
        this.mark("failed", "turnOff");
      }
    },
    async setScene(scene) {
      this.activeMode = scene;
      try {
        await this.strip.setScene(scene);
        this.mark("sent", scene);
      } catch (e) {
        this.mark("failed", scene);
      }
    },
    async setMusic(music) {
      this.activeMode = music;
      try {
        await this.strip.setScene(music);
        this.mark("sent", music);
      } catch (e) {
        this.mark("failed", music);
      }
    },
    async brightnessChange(value) {
      try {
        await this.strip.setBrightness(value);
        this.mark("sent", "brightness");
      } catch (e) {
        this.mark("failed", "brightness");
      }
    },
    async onChangeHandler(color) {
      let hexColor = color.toHEXA().toString();
      try {
        await this.strip.setColor(hexColor);
        this.mark("sent", "color");
        this.picker.setColor(hexColor);
      } catch (e) {
        this.mark("failed", "color");
      }
    },
    async sendCustomCommand() {
      try {
        await this.strip.runStringCommand(this.customCommand);
        this.mark("sent", "custom command");
      } catch (e) {
        this.mark("failed", "custom command");
      }
    },
  },
  mounted() {
    this.picker = createPicker(this.onChangeHandler);
  },
};
</script>

<style>
.pcr-button {
  border: 1px solid #d9d9d4;
  border-radius: 8px;
}
.pickr {
  display: inline;
}
</style>