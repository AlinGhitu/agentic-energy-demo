import { describe, expect, it } from "vitest";
import type { ActionLogEntry, ActionDefinition } from "@demo/core";
import { registerLogged } from "@demo/core";
import site from "../agent/site.json";
import { SUMMARIES, supplierActions } from "../src/domain/actions";
import { Portal } from "../src/domain/portal";

const NOW = new Date(2027, 0, 5, 12);
const METER = "DEMO-METER-1";
const portal = () => new Portal(() => NOW);

describe("tariffs", () => {
  it("compares costs at 300 kWh, cheapest first, against amounts worked out by hand", () => {
    expect(portal().estimateCost({ monthly_kwh: 300 }).map((row) => [row.tariff_id, row.eur_per_month])).toEqual([
      ["fixed-12", 87.1], ["plus-12", 88.2], ["green-12", 89.9], ["flex", 92.4],
    ]);
  });
  it("charges only the standing charge at 0 kWh and keeps to the asked tariffs", () => {
    expect(portal().estimateCost({ monthly_kwh: 0, tariff_ids: ["flex"] })).toEqual([
      { tariff_id: "flex", name: "Everyday Flex", eur_per_month: 6.9, eur_per_year: 82.8 },
    ]);
  });
});

describe("tariffs at the customer's own usage", () => {
  it("puts the cheapest first and rounds its saving from exact costs", () => {
    // 4090 * 0.285 + 82.80 = 1248.45 and 4090 * 0.262 + 102 = 1173.58, so 74.87 less
    const { rows, cheapest, saving_eur } = portal().compareTariffs();
    expect(rows.map((row) => [row.id, row.eur_per_year, row.current])).toEqual([
      ["fixed-12", 1173.58, false], ["plus-12", 1175.51, false], ["green-12", 1210.61, false], ["flex", 1248.45, true],
    ]);
    expect([cheapest, saving_eur]).toEqual(["Steady 12", 75]);
  });
  it("has no saving on the cheapest tariff", () => {
    const p = portal();
    p.contract.tariff_id = "fixed-12";
    expect(p.compareTariffs().saving_eur).toBe(0);
  });
});

describe("usage", () => {
  it("flags only February and shares only the yearly sum, in every month of the year", () => {
    for (let month = 0; month < 12; month += 1) {
      const p = new Portal(() => new Date(2027, month, 1));
      expect(p.readings().filter((r) => r.unusual).map((r) => r.month.slice(5))).toEqual(["02"]);
      expect(p.shareAnnualUsage()).toEqual({ annual_kwh: 4090 });
    }
  });
  it("filters by period, both ends included", () => {
    const rows = portal().getConsumption({ meter_id: METER, from: "2026-02-01", to: "2026-03-31" });
    expect(rows).toMatchObject([{ month: "2026-02", kwh: 640 }, { month: "2026-03", kwh: 350 }]);
    expect(portal().getConsumption({ meter_id: METER, from: "2026-05-01", to: "2026-04-01" })).toMatchObject({ ok: false });
    expect(portal().getConsumption({ meter_id: "OTHER" })).toMatchObject({ ok: false, field: "meter_id" });
  });
  it("projects the next bill from October to December", () => {
    // (300 + 350 + 420) / 3 = 357 kWh; 357 * 0.285 + 6.90 = 108.645
    const bill = portal().projectNextBill();
    expect(bill.kwh).toBe(357);
    expect(bill.eur).toBeCloseTo(108.645, 1);
  });
});

describe("meter reading", () => {
  it("accepts both limits, stays pending and can be undone", () => {
    for (const kwh of [4120, 7120]) {
      const p = portal();
      const result = p.submitMeterReading({ meter_id: METER, kwh, date: "2027-01-05" });
      expect(result).toMatchObject({ index_kwh: kwh, status: "pending" });
      expect(p.undo((result as { undo_token: string }).undo_token)).toBe(true);
      expect(p.pendingReadings).toEqual([]);
    }
  });
  it("refuses a wrong number, date or second reading and changes nothing", () => {
    const p = portal();
    for (const bad of [{ kwh: 4119 }, { kwh: 7121 }, { date: "2027-01-06" }, { date: "2027-02-30" }, { meter_id: "OTHER" }]) {
      expect(p.submitMeterReading({ meter_id: METER, kwh: 4210, date: "2027-01-05", ...bad })).toMatchObject({ ok: false });
    }
    expect(p.pendingReadings).toEqual([]);
    p.submitMeterReading({ meter_id: METER, kwh: 4210, date: "2027-01-05" });
    expect(p.submitMeterReading({ meter_id: METER, kwh: 4211, date: "2027-01-05" })).toMatchObject({ ok: false });
    expect(p.pendingReadings).toHaveLength(1);
  });
});

describe("tariff change", () => {
  it("prepares without signing, then signs once", () => {
    const p = portal();
    const draft = p.prepareTariffChange({ tariff_id: "green-12", effective_date: "2027-01-19" }) as { draft_id: string };
    expect(p.draft?.state).toBe("draft");
    expect(p.checkTariffChange(draft.draft_id)).toMatchObject({ ok: true, rows: {
      // 4090 * 0.269 + 12 * 9.20 = 1210.61 and 4090 * 0.285 + 12 * 6.90 = 1248.45
      "New tariff": "Green Wind 12", "Starts on": "19 Jan 2027", "Yearly cost at 4,090 kWh": "€1,210.61, now €1,248.45",
    } });
    expect(p.draft?.state).toBe("draft");
    expect(p.submitTariffChange(draft)).toMatchObject({ ok: true, state: "signed" });
    expect(p.submitTariffChange(draft)).toMatchObject({ ok: false });
    expect(p.undo(draft.draft_id)).toBe(false);
    expect(p.prepareTariffChange({ tariff_id: "fixed-12", effective_date: "2027-01-19" })).toMatchObject({ ok: false });
  });
  it("refuses the current tariff and days outside the notice period", () => {
    const p = portal();
    expect(p.prepareTariffChange({ tariff_id: "flex", effective_date: "2027-01-19" })).toMatchObject({ ok: false });
    expect(p.prepareTariffChange({ tariff_id: "green-12", effective_date: "2027-01-18" })).toMatchObject({ ok: false });
    expect(p.prepareTariffChange({ tariff_id: "green-12", effective_date: "2027-04-06" })).toMatchObject({ ok: false });
    expect(p.draft).toBeNull();
    expect(p.prepareTariffChange({ tariff_id: "green-12", effective_date: "2027-04-05" })).toMatchObject({ state: "draft" });
  });
  it("refuses an old draft id after a newer draft", () => {
    const p = portal();
    const first = p.prepareTariffChange({ tariff_id: "green-12", effective_date: "2027-01-19" }) as { draft_id: string };
    p.prepareTariffChange({ tariff_id: "fixed-12", effective_date: "2027-01-19" });
    expect(p.submitTariffChange(first)).toMatchObject({ ok: false });
    expect(p.draft).toMatchObject({ tariff_id: "fixed-12", state: "draft" });
  });
});

describe("multi-site offer", () => {
  it("puts every site in one request, which can be undone", () => {
    const p = portal();
    const sites = [{ label: " Shop ", annual_kwh: 9000 }, { label: "Bakery", annual_kwh: 21000 }, { label: "Store", annual_kwh: 4000 }];
    const offer = p.requestMultisiteOffer({ sites }) as { undo_token: string };
    expect(offer).toMatchObject({ total_annual_kwh: 34000, sites: [{ label: "Shop" }, { label: "Bakery" }, { label: "Store" }] });
    expect(p.requestMultisiteOffer({ sites: sites.slice(0, 1) })).toMatchObject({ ok: false });
    expect(p.undo(offer.undo_token)).toBe(true);
    expect(p.offers).toEqual([]);
  });
});

describe("actions", () => {
  it("match the published list, and only signing is irreversible", () => {
    const actions = supplierActions(portal());
    expect(actions.map((a) => a.name).sort()).toEqual([...site.actions].sort());
    expect(actions.filter((a) => a.effect === "irreversible").map((a) => a.name)).toEqual(["submit_tariff_change"]);
    expect(actions.filter((a) => a.effect === "write").map((a) => a.name)).toEqual(["submit_meter_reading", "prepare_tariff_change", "request_multisite_offer"]);
  });
  it("log each call with its arguments and result", async () => {
    const registered: ActionDefinition[] = [];
    const log: ActionLogEntry[] = [];
    registerLogged({ register: (definition) => registered.push(definition) }, supplierActions(portal()), log, SUMMARIES);
    await registered.find((a) => a.name === "estimate_cost")!.execute({ monthly_kwh: 0, tariff_ids: ["flex"] });
    expect(log).toMatchObject([{ id: 1, name: "estimate_cost", args: { monthly_kwh: 0 }, result: [{ eur_per_month: 6.9 }] }]);
    expect(log[0]!.summary).toBe("Compared tariff costs at 0 kWh a month.");
    await registered.find((a) => a.name === "submit_tariff_change")!.execute({ draft_id: "old" });
    expect(log[0]!.summary).toBe("Changed nothing: This draft is no longer the current one. Prepare the change again.");
  });
  it("have a sentence each for the log", () => {
    expect(Object.keys(SUMMARIES).sort()).toEqual(supplierActions(portal()).map((a) => a.name).sort());
  });
});
