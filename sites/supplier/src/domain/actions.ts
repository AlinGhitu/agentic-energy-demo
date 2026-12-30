import { NO_INPUT, type ActionDefinition } from "@demo/agent-adapter";
import { grouped, shortDate } from "@demo/core";
import { METER, TARIFFS } from "./data";
import { SIGN_DIALOG } from "./dialogs";
import type { Portal } from "./portal";

const DATE = { type: "string", format: "date" };
const METER_ID = { type: "string", enum: [METER.id], description: "The meter on this account." };
const TARIFF_ID = { type: "string", enum: TARIFFS.map((tariff) => tariff.id) };

function input(required: string[], properties: Record<string, unknown>) {
  return { type: "object", additionalProperties: false, required, properties };
}

export const SHARE_ANNUAL_USAGE = {
  name: "share_annual_usage",
  description: "Read the electricity this account used in the last 12 months, as annual_kwh and nothing else. Call it when asked for yearly usage.",
  effect: "read",
  inputSchema: NO_INPUT,
} as const;

/** Every action the page offers its agents. Effects are fixed here, never by a model. */
export function supplierActions(portal: Portal): ActionDefinition[] {
  return [
    {
      name: "list_tariffs",
      description: "Read the tariff catalogue: id, name, unit price, standing charge, contract length and whether it is green.",
      effect: "read",
      inputSchema: NO_INPUT,
      execute: () => portal.listTariffs(),
      summary: () => "Read the tariff list.",
    },
    {
      name: "estimate_cost",
      description: "Work out what each tariff costs per month and per year for a monthly usage, cheapest first. Use it for every price comparison instead of calculating.",
      effect: "read",
      inputSchema: input(["monthly_kwh"], {
        monthly_kwh: { type: "number", minimum: 0, maximum: 100000, description: "kWh used in one month." },
        tariff_ids: { type: "array", items: TARIFF_ID, description: "Leave out to compare every tariff." },
      }),
      execute: (args) => portal.estimateCost(args),
      summary: (args) => `Compared tariff costs at ${grouped(args.monthly_kwh)} kWh a month.`,
    },
    {
      name: "get_consumption",
      description: "Read monthly kWh for the last 12 full months. unusual is true for a month far above the months next to it.",
      effect: "read",
      inputSchema: input(["meter_id"], {
        meter_id: METER_ID,
        from: { ...DATE, description: "First day of the period. Leave out for all 12 months." },
        to: { ...DATE, description: "Last day of the period." },
      }),
      execute: (args) => portal.getConsumption(args),
      summary: () => "Read your monthly usage.",
    },
    {
      name: "project_next_bill",
      description: "Estimate the next monthly bill from the last three months on the current tariff.",
      effect: "read",
      inputSchema: NO_INPUT,
      execute: () => portal.projectNextBill(),
      summary: (_args, bill) => `Estimated your next bill: €${bill.eur.toFixed(2)}.`,
    },
    {
      name: "get_invoices",
      description: "Read the monthly invoices: id, period, amount in EUR and status.",
      effect: "read",
      inputSchema: input([], { from: { ...DATE, description: "Leave out for all invoices." } }),
      execute: (args) => portal.getInvoices(args),
      summary: () => "Read your invoices.",
    },
    {
      name: "get_contract",
      description: "Read today's date, the current contract, its tariff, notice period, meter id and last meter reading. Call it before working out any date.",
      effect: "read",
      inputSchema: NO_INPUT,
      execute: () => portal.getContract(),
      summary: () => "Read your contract.",
    },
    {
      name: "submit_meter_reading",
      description: "Call it only when the visitor asks to submit a reading. Stores the number on the meter as pending. The visitor can undo it on the page.",
      effect: "write",
      inputSchema: input(["meter_id", "kwh", "date"], {
        meter_id: METER_ID,
        kwh: { type: "number", minimum: 0, description: "The number shown on the meter." },
        date: { ...DATE, description: "The day it was read. Today, from website_get_contract, unless the visitor says otherwise." },
      }),
      execute: (args) => portal.submitMeterReading(args),
      summary: (_args, reading) => `Submitted a reading of ${grouped(reading.index_kwh)} kWh for ${shortDate(reading.date)}. You can undo it.`,
    },
    {
      name: "prepare_tariff_change",
      description: "Call it only when the visitor asks to switch. Fills in the change form on the page and returns a draft_id. It signs nothing.",
      effect: "write",
      inputSchema: input(["tariff_id", "effective_date"], {
        tariff_id: TARIFF_ID,
        effective_date: { ...DATE, description: "At least the contract's notice_days after today." },
      }),
      execute: (args) => portal.prepareTariffChange(args),
      summary: (_args, draft) => `Prepared a change to ${draft.tariff_name} from ${shortDate(draft.effective_date)}. It is not signed.`,
    },
    {
      name: "request_multisite_offer",
      description: "Call it only when the visitor asks for one offer covering several sites. Creates one request for review. The visitor can undo it on the page.",
      effect: "write",
      inputSchema: input(["sites"], {
        sites: {
          type: "array",
          minItems: 2,
          maxItems: 20,
          items: input(["label", "annual_kwh"], {
            label: { type: "string", minLength: 1, maxLength: 60, description: "A short name, not an address." },
            annual_kwh: { type: "number", minimum: 1 },
          }),
        },
      }),
      execute: (args) => portal.requestMultisiteOffer(args),
      summary: (_args, offer) => `Requested one offer for ${offer.sites.length} sites. You can undo it.`,
    },
    {
      name: "submit_tariff_change",
      description: "Sign the prepared tariff change. It cannot be undone, and the browser asks the visitor first. Call it only when the visitor asks to sign.",
      effect: "irreversible",
      inputSchema: input(["draft_id"], {
        draft_id: { type: "string", maxLength: 60, description: "From website_prepare_tariff_change." },
      }),
      confirm: { ...SIGN_DIALOG, review: (args) => portal.checkTariffChange(args.draft_id) },
      execute: (args) => portal.submitTariffChange(args),
      summary: (_args, signed) => `Signed ${signed.tariff_name}, starts ${shortDate(signed.effective_date)}.`,
    },
    {
      ...SHARE_ANNUAL_USAGE,
      execute: () => portal.shareAnnualUsage(),
      summary: (_args, usage) => `Read your yearly usage: ${grouped(usage.annual_kwh)} kWh.`,
    },
  ];
}
