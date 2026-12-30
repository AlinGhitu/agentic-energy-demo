<script setup lang="ts">
import { computed } from "vue";
import { grouped } from "@demo/core";
import { EXAMPLE_KWH, type Installer, type SizeEstimate } from "../domain/installer";
import { layOutPanels, MAX_PANELS, type PanelBox } from "../domain/roof";

const { installer } = defineProps<{ installer: Installer }>();
const size = computed(() => installer.estimate ?? (installer.estimateSystemSize({ annual_kwh: EXAMPLE_KWH }) as SizeEstimate));
const panels = computed(() => layOutPanels(size.value.panels_from, size.value.panels_to));
const range = computed(() => {
  const { panels_from, panels_to } = size.value;
  if (panels_to === 1) return "1 panel";
  return panels_from === panels_to ? `${grouped(panels_to)} panels` : `${grouped(panels_from)} to ${grouped(panels_to)} panels`;
});

/** The cell lines inside one panel. */
function cells({ x, y, width, height }: PanelBox): string {
  const down = [1, 2].map((i) => `M${x + (width * i) / 3} ${y}v${height}`);
  const across = [1, 2].map((i) => `M${x} ${y + (height * i) / 3}h${width}`);
  return [...down, ...across].join("");
}
</script>

<template>
  <figure class="roof">
    <svg viewBox="40 40 580 360" role="img" :aria-label="`A roof with room for ${range}`">
      <path d="M40 240 118 44h424l78 196z" fill="#c98a00" />
      <template v-for="(panel, i) in panels" :key="i">
        <rect
          :x="panel.x" :y="panel.y" :width="panel.width" :height="panel.height" stroke-width="2"
          :fill="panel.solid ? '#14305c' : 'none'" :stroke="panel.solid ? '#8fb4e8' : '#14305c'"
          :stroke-dasharray="panel.solid ? undefined : '6 5'" :data-panel="panel.solid ? 'solid' : 'outline'"
        />
        <path v-if="panel.solid" :d="cells(panel)" stroke="#8fb4e8" opacity=".55" />
      </template>
      <path d="M76 240h508v160H76z" fill="#fff3cc" />
      <path d="M130 290h90v110h-90zM300 290h70v60h-70zM440 290h70v60h-70z" fill="#14305c" />
    </svg>
    <figcaption>
      <span>{{ installer.estimate ? "Your estimate" : "Example" }}: {{ range }} for {{ grouped(size.annual_kwh) }} kWh a year.<template v-if="size.panels_to > MAX_PANELS"> The drawing stops at {{ MAX_PANELS }}.</template></span>
    </figcaption>
  </figure>
</template>
