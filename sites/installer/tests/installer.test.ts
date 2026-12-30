import { describe, expect, it } from "vitest";
import site from "../agent/site.json";
import { installerActions, SUMMARIES } from "../src/domain/actions";
import { DISCLAIMER, Installer } from "../src/domain/installer";
import { layOutPanels } from "../src/domain/roof";

// A Tuesday.
const installer = () => new Installer("https://supplier.example/", () => new Date(2027, 0, 5, 12));

describe("system size", () => {
  it("turns 4,090 kWh into the range worked out by hand", () => {
    // 4090/1200 = 3.41 kWp and 4090/1000 = 4.09 kWp, over 0.44 kWp panels: 7.7 and 9.3
    expect(installer().estimateSystemSize({ annual_kwh: 4090 })).toEqual({
      annual_kwh: 4090, kwp_from: 3.4, kwp_to: 4.1, panels_from: 8, panels_to: 10, disclaimer: DISCLAIMER,
    });
    expect(installer().estimateSystemSize({ annual_kwh: 0 })).toMatchObject({ ok: false });
  });
});

describe("roof", () => {
  it("draws the low estimate solid and the rest as outlines", () => {
    const panels = layOutPanels(8, 10);
    expect(panels.map((panel) => panel.solid)).toEqual([...Array(8).fill(true), false, false]);
    expect(panels[0]).toMatchObject({ width: 63, height: 72 });
  });
  it("draws 40 solid panels above 40", () => {
    const panels = layOutPanels(38, 46);
    expect(panels).toHaveLength(40);
    expect(panels.every((panel) => panel.solid)).toBe(true);
  });
  it("keeps every panel on the roof, whose left edge runs from 118,44 to 40,240", () => {
    for (let count = 1; count <= 40; count += 1) {
      for (const { x, y, width, height } of layOutPanels(count, count)) {
        const edge = 118 - ((y - 44) * 78) / 196;
        expect(x).toBeGreaterThan(edge);
        expect(x + width).toBeLessThan(660 - edge);
        expect(y).toBeGreaterThan(44);
        expect(y + height).toBeLessThan(240);
      }
    }
  });
});

describe("size card", () => {
  it("shows the assistant's estimate and keeps it after a refused one", () => {
    const i = installer();
    const estimate = installerActions(i).find((a) => a.name === "estimate_system_size")!.execute;
    estimate({ annual_kwh: 4090 });
    estimate({ annual_kwh: 0 });
    expect(i.estimate).toMatchObject({ annual_kwh: 4090, kwp_from: 3.4 });
    expect(i.estimateFrom).toBe("assistant");
  });
});

describe("site survey", () => {
  it("books once, with a trimmed label", () => {
    const i = installer();
    expect(i.requestSiteSurvey({ preferred_date: "2027-01-08", contact_label: " Blue house " })).toMatchObject({ ok: true, contact_label: "Blue house" });
    expect(i.requestSiteSurvey({ preferred_date: "2027-01-11", contact_label: "Again" })).toMatchObject({ ok: false });
    expect(i.survey?.preferred_date).toBe("2027-01-08");
  });
  it("starts and ends the bookable days on a weekday", () => {
    // 30 Dec 2026 is a Wednesday: 3 days later is a Saturday and 60 days later a Sunday.
    const i = new Installer("https://supplier.example/", () => new Date(2026, 11, 30, 12));
    expect(i.info()).toMatchObject({ earliest_survey: "2027-01-04", latest_survey: "2027-02-26" });
    for (const date of ["2027-01-04", "2027-02-26"]) {
      expect(i.checkSurvey({ preferred_date: date, contact_label: "Home" })).toMatchObject({ ok: true });
    }
  });
  it("refuses weekends, days outside the window and an empty label", () => {
    const i = installer();
    for (const date of ["2027-01-07", "2027-01-09", "2027-01-10", "2027-03-08", "2027-02-30"]) {
      expect(i.checkSurvey({ preferred_date: date, contact_label: "Home" })).toMatchObject({ ok: false, field: "preferred_date" });
    }
    expect(i.checkSurvey({ preferred_date: "2027-01-08", contact_label: "  " })).toMatchObject({ ok: false, field: "contact_label" });
    expect(i.survey).toBeNull();
  });
});

it("publishes exactly the registered actions", () => {
  const actions = installerActions(installer());
  expect(actions.map((a) => a.name).sort()).toEqual([...site.actions].sort());
  expect(Object.keys(SUMMARIES).sort()).toEqual([...site.actions].sort());
  expect(actions.filter((a) => a.effect !== "read").map((a) => a.name)).toEqual(["request_site_survey"]);
});
