import { plainCopy, refuse, type ActionLogEntry, type Refusal } from "@demo/agent-adapter";
import { addDays, isoDate, longDate, parseIsoDate, shortDate } from "@demo/core";

/** Invented planning figures: yearly output per installed kWp, and one panel's power. */
const YIELD_KWH_PER_KWP = { low: 1000, high: 1200 };
const PANEL_KWP = 0.44;
const SURVEY_DAYS = { first: 3, last: 60 };
export const DISCLAIMER = "Demo estimate from invented planning figures, not an offer. A survey is needed for a real size.";

/** The yearly usage in the recorded example, and on the roof before any estimate. */
export const EXAMPLE_KWH = 4090;

export interface SizeEstimate {
  annual_kwh: number;
  kwp_from: number;
  kwp_to: number;
  panels_from: number;
  panels_to: number;
  disclaimer: string;
}
export interface Survey { confirmation: string; preferred_date: string; contact_label: string }

const isWeekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6;
/** The date itself, or the nearest weekday after it (step 1) or before it (step -1). */
const toWeekday = (date: Date, step: 1 | -1): Date => (isWeekend(date) ? toWeekday(addDays(date, step), step) : date);
const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/** The installer's page. Its forms and the agents' actions call these same methods. */
export class Installer {
  estimate: SizeEstimate | null = null;
  estimateFrom: "page" | "assistant" = "page";
  survey: Survey | null = null;
  log: ActionLogEntry[] = [];

  constructor(
    private readonly supplierPage: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  info() {
    return {
      today: isoDate(this.now()),
      today_long: longDate(isoDate(this.now())),
      services: ["roof solar panel systems", "site surveys"],
      survey_days: "Monday to Friday",
      earliest_survey: isoDate(toWeekday(addDays(this.now(), SURVEY_DAYS.first), 1)),
      latest_survey: isoDate(toWeekday(addDays(this.now(), SURVEY_DAYS.last), -1)),
      partner_supplier_page: this.supplierPage,
      booked_survey: plainCopy(this.survey),
    };
  }

  estimateSystemSize(input: { annual_kwh: number }): SizeEstimate | Refusal {
    if (!(input.annual_kwh > 0)) return refuse("The yearly usage must be above 0 kWh.", "annual_kwh");
    const from = input.annual_kwh / YIELD_KWH_PER_KWP.high;
    const to = input.annual_kwh / YIELD_KWH_PER_KWP.low;
    return {
      annual_kwh: input.annual_kwh,
      kwp_from: oneDecimal(from),
      kwp_to: oneDecimal(to),
      panels_from: Math.ceil(from / PANEL_KWP),
      panels_to: Math.ceil(to / PANEL_KWP),
      disclaimer: DISCLAIMER,
    };
  }

  /** Work out a size and show it in the page's size card, with who asked for it. */
  showEstimate(input: { annual_kwh: number }, from: "page" | "assistant"): SizeEstimate | Refusal {
    const result = this.estimateSystemSize(input);
    if ("reason" in result) return result;
    this.estimate = result;
    this.estimateFrom = from;
    return result;
  }

  /** Read-only check for a booking. The confirmation dialog shows its rows. */
  checkSurvey(input: { preferred_date: string; contact_label: string }): { ok: true; rows: Record<string, string> } | Refusal {
    if (this.survey) return refuse(`A survey is already booked for ${shortDate(this.survey.preferred_date)}.`);
    const label = input.contact_label.trim();
    if (!label) return refuse("The visit needs a short name.", "contact_label");
    const date = parseIsoDate(input.preferred_date);
    if (!date) return refuse("The survey date is not a valid date.", "preferred_date");
    const { earliest_survey, latest_survey } = this.info();
    if (input.preferred_date < earliest_survey || input.preferred_date > latest_survey) {
      return refuse(`Surveys can be booked between ${shortDate(earliest_survey)} and ${shortDate(latest_survey)}.`, "preferred_date");
    }
    if (isWeekend(date)) return refuse("Surveys run Monday to Friday.", "preferred_date");
    return { ok: true, rows: { Date: shortDate(input.preferred_date), "Name for this visit": label } };
  }

  requestSiteSurvey(input: { preferred_date: string; contact_label: string }) {
    const check = this.checkSurvey(input);
    if (!check.ok) return check;
    this.survey = { confirmation: "demo-survey-1", preferred_date: input.preferred_date, contact_label: input.contact_label.trim() };
    return { ok: true, ...plainCopy(this.survey) };
  }
}
