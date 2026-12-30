import { addDays, isoDate, longDate, parseIsoDate, plainCopy, refuse, type ActionLogEntry, type Refusal } from "@demo/core";

/** Invented planning figures: yearly output per installed kWp, and one panel's power. */
const YIELD_KWH_PER_KWP = { low: 1000, high: 1200 };
const PANEL_KWP = 0.44;
const SURVEY_DAYS = { first: 3, last: 60 };
export const DISCLAIMER = "Demo estimate from invented planning figures, not an offer. A survey is needed for a real size.";

export interface SizeEstimate {
  annual_kwh: number;
  kwp_from: number;
  kwp_to: number;
  panels_from: number;
  panels_to: number;
  disclaimer: string;
}
export interface Survey { confirmation: string; preferred_date: string; contact_label: string }

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

/** The installer's page. Its forms and the agents' actions call these same methods. */
export class Installer {
  estimate: SizeEstimate | null = null;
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
      earliest_survey: isoDate(addDays(this.now(), SURVEY_DAYS.first)),
      latest_survey: isoDate(addDays(this.now(), SURVEY_DAYS.last)),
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

  /** Read-only check for a booking. The confirmation dialog shows its rows. */
  checkSurvey(input: { preferred_date: string; contact_label: string }): { ok: true; rows: Record<string, string> } | Refusal {
    if (this.survey) return refuse(`A survey is already booked for ${this.survey.preferred_date}.`);
    const label = input.contact_label.trim();
    if (!label) return refuse("The visit needs a short label.", "contact_label");
    const date = parseIsoDate(input.preferred_date);
    if (!date) return refuse("The survey date is not a valid date.", "preferred_date");
    const { earliest_survey, latest_survey } = this.info();
    if (input.preferred_date < earliest_survey || input.preferred_date > latest_survey) {
      return refuse(`Surveys can be booked between ${earliest_survey} and ${latest_survey}.`, "preferred_date");
    }
    if (date.getDay() === 0 || date.getDay() === 6) return refuse("Surveys run Monday to Friday.", "preferred_date");
    return { ok: true, rows: { Date: longDate(input.preferred_date), "Label for the visit": label } };
  }

  requestSiteSurvey(input: { preferred_date: string; contact_label: string }) {
    const check = this.checkSurvey(input);
    if (!check.ok) return check;
    this.survey = { confirmation: "demo-survey-1", preferred_date: input.preferred_date, contact_label: input.contact_label.trim() };
    return { ok: true, ...plainCopy(this.survey) };
  }
}
