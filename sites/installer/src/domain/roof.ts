export const MAX_PANELS = 40;

export interface PanelBox { x: number; y: number; width: number; height: number; solid: boolean }

/** The part of the drawn roof that takes panels, in the drawing's own units. */
const AREA = { centreX: 330, centreY: 141, width: 408, height: 166 };
const PANEL = { width: 63, height: 72 };
const GAP = 6;

/**
 * Place the panels on the roof: solid up to the low estimate, outlined up to the high one.
 * The roof keeps its size, so many panels are drawn smaller. Above 40, all 40 are solid.
 */
export function layOutPanels(from: number, to: number): PanelBox[] {
  const count = Math.min(to, MAX_PANELS);
  const solid = to > MAX_PANELS ? MAX_PANELS : from;
  let best = { scale: 0, columns: 1, rows: 1 };
  for (let rows = 1; rows <= count; rows += 1) {
    const columns = Math.ceil(count / rows);
    const scale = Math.min(
      1,
      (AREA.width - GAP * (columns - 1)) / columns / PANEL.width,
      (AREA.height - GAP * (rows - 1)) / rows / PANEL.height,
    );
    if (scale > best.scale) best = { scale, columns, rows };
  }
  const width = PANEL.width * best.scale;
  const height = PANEL.height * best.scale;
  const left = AREA.centreX - (best.columns * (width + GAP) - GAP) / 2;
  const top = AREA.centreY - (best.rows * (height + GAP) - GAP) / 2;
  return Array.from({ length: count }, (_, i) => ({
    x: left + (i % best.columns) * (width + GAP),
    y: top + Math.floor(i / best.columns) * (height + GAP),
    width,
    height,
    solid: i < solid,
  }));
}
