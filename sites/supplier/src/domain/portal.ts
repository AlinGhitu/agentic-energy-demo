import { plainCopy, refuse, type ActionLogEntry, type Refusal } from "@demo/agent-adapter";
import { addDays, grouped, isoDate, parseIsoDate, shortDate } from "@demo/core";
import { CONTRACT, KWH_BY_MONTH, METER, TARIFFS, type Tariff } from "./data";

export interface Reading { meter_id: string; month: string; kwh: number; source: "smart"; unusual: boolean }
export interface PendingReading { undo_token: string; meter_id: string; index_kwh: number; date: string; status: "pending" }
export interface ChangeDraft { draft_id: string; tariff_id: string; tariff_name: string; effective_date: string; state: "draft" | "signed" }
export interface OfferSite { label: string; annual_kwh: number }
export interface OfferRequest { undo_token: string; sites: OfferSite[]; total_annual_kwh: number; status: "ready for review" }

/** An unusual month uses at least this many times the average of its neighbours. */
const UNUSUAL_RATIO = 1.4;
const MAX_INDEX_JUMP_KWH = 3000;
const MAX_CHANGE_DAYS = 90;

const cents = (value: number) => Math.round(value * 100) / 100;
const eurPerMonth = (tariff: Tariff, kwh: number) => tariff.unit_price_eur_per_kwh * kwh + tariff.standing_charge_eur_per_month;

/**
 * The customer portal. The page's forms and the agents' actions call these same
 * methods, so both follow one set of rules. A refused call changes nothing.
 */
export class Portal {
  contract = { ...CONTRACT };
  pendingReadings: PendingReading[] = [];
  draft: ChangeDraft | null = null;
  offers: OfferRequest[] = [];
  log: ActionLogEntry[] = [];
  private counter = 0;

  constructor(private readonly now: () => Date = () => new Date()) {}

  today(): string {
    return isoDate(this.now());
  }

  listTariffs(): Tariff[] {
    return plainCopy(TARIFFS);
  }

  estimateCost(input: { monthly_kwh: number; tariff_ids?: string[] }) {
    const ids = input.tariff_ids?.length ? input.tariff_ids : TARIFFS.map((tariff) => tariff.id);
    return TARIFFS.filter((tariff) => ids.includes(tariff.id))
      .map((tariff) => {
        const perMonth = eurPerMonth(tariff, input.monthly_kwh);
        return {
          tariff_id: tariff.id,
          name: tariff.name,
          eur_per_month: cents(perMonth),
          eur_per_year: cents(perMonth * 12),
        };
      })
      .sort((a, b) => a.eur_per_month - b.eur_per_month);
  }

  /**
   * Every tariff at this customer's own yearly usage, cheapest first, and what the cheapest
   * would save in whole euros. The saving comes from unrounded costs.
   */
  compareTariffs() {
    const monthlyKwh = this.annualKwh() / 12;
    const rows = this.estimateCost({ monthly_kwh: monthlyKwh }).map((cost) => ({
      ...cost,
      ...TARIFFS.find((tariff) => tariff.id === cost.tariff_id)!,
      current: cost.tariff_id === this.contract.tariff_id,
    }));
    const [cheapest, current] = [rows[0]!, rows.find((row) => row.current)!];
    const saving = 12 * (eurPerMonth(current, monthlyKwh) - eurPerMonth(cheapest, monthlyKwh));
    return { rows, cheapest: cheapest.name, saving_eur: Math.round(saving) };
  }

  /** The last 12 full months, oldest first. */
  readings(): Reading[] {
    const now = this.now();
    const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 12 + i, 1));
    const kwh = months.map((month) => KWH_BY_MONTH[month.getMonth()]!);
    return months.map((month, i) => {
      const neighbours = [kwh[i - 1], kwh[i + 1]].filter((value) => value !== undefined);
      const average = neighbours.reduce((sum, value) => sum + value, 0) / neighbours.length;
      return {
        meter_id: METER.id,
        month: isoDate(month).slice(0, 7),
        kwh: kwh[i]!,
        source: "smart",
        unusual: kwh[i]! >= average * UNUSUAL_RATIO,
      };
    });
  }

  getConsumption(input: { meter_id: string; from?: string; to?: string }) {
    if (input.meter_id !== METER.id) return refuse(`There is no meter ${input.meter_id} on this account.`, "meter_id");
    const from = input.from?.slice(0, 7) ?? "";
    const to = input.to?.slice(0, 7) ?? "9999-12";
    if (from > to) return refuse("The start of the period is after its end.", "from");
    return this.readings().filter((reading) => reading.month >= from && reading.month <= to);
  }

  /** Next bill: the average of the last three months on the current tariff. */
  projectNextBill() {
    const recent = this.readings().slice(-3);
    const kwh = Math.round(recent.reduce((sum, reading) => sum + reading.kwh, 0) / recent.length);
    const cost = this.estimateCost({ monthly_kwh: kwh, tariff_ids: [this.contract.tariff_id] })[0]!;
    return { basis: "average of the last 3 months", kwh, eur: cost.eur_per_month };
  }

  getInvoices(input: { from?: string } = {}) {
    const from = input.from?.slice(0, 7) ?? "";
    // Past invoices stay on the tariff they were billed on, also after a change.
    return this.readings()
      .filter((reading) => reading.month >= from)
      .map((reading) => ({
        id: `DEMO-INV-${reading.month}`,
        period: reading.month,
        amount_eur: this.estimateCost({ monthly_kwh: reading.kwh, tariff_ids: [CONTRACT.tariff_id] })[0]!.eur_per_month,
        status: "paid",
      }));
  }

  getContract() {
    const tariff = TARIFFS.find((entry) => entry.id === this.contract.tariff_id)!;
    return { ...plainCopy(this.contract), tariff_name: tariff.name, meter_id: METER.id, last_index_kwh: METER.last_index_kwh, today: this.today() };
  }

  submitMeterReading(input: { meter_id: string; kwh: number; date: string }): PendingReading | Refusal {
    if (input.meter_id !== METER.id) return refuse(`There is no meter ${input.meter_id} on this account.`, "meter_id");
    if (!parseIsoDate(input.date)) return refuse("The reading date is not a valid date.", "date");
    if (input.date > this.today()) return refuse("The reading date is in the future.", "date");
    if (input.kwh < METER.last_index_kwh) return refuse(`The meter already showed ${grouped(METER.last_index_kwh)} kWh, so a lower number cannot be right.`, "kwh");
    if (input.kwh > METER.last_index_kwh + MAX_INDEX_JUMP_KWH) return refuse(`That is more than ${grouped(MAX_INDEX_JUMP_KWH)} kWh above the last reading of ${grouped(METER.last_index_kwh)} kWh. Please check the number.`, "kwh");
    if (this.pendingReadings.length) return refuse("A reading is already pending. Undo it on the page first.");
    const reading: PendingReading = { undo_token: this.nextId("reading"), meter_id: input.meter_id, index_kwh: input.kwh, date: input.date, status: "pending" };
    this.pendingReadings.push(reading);
    return plainCopy(reading);
  }

  prepareTariffChange(input: { tariff_id: string; effective_date: string }): ChangeDraft | Refusal {
    const problem = this.changeProblem(input.tariff_id, input.effective_date);
    if (problem) return problem;
    const tariff = TARIFFS.find((entry) => entry.id === input.tariff_id)!;
    this.draft = { draft_id: this.nextId("draft"), tariff_id: tariff.id, tariff_name: tariff.name, effective_date: input.effective_date, state: "draft" };
    return plainCopy(this.draft);
  }

  /** Read-only check for signing. The confirmation dialog shows its rows. */
  checkTariffChange(draftId: string): { ok: true; rows: Record<string, string> } | Refusal {
    if (this.draft?.state !== "draft" || this.draft.draft_id !== draftId) {
      return refuse("This draft is no longer the current one. Prepare the change again.", "draft_id");
    }
    // The page may have stayed open past the earliest allowed day.
    const problem = this.changeProblem(this.draft.tariff_id, this.draft.effective_date);
    if (problem) return problem;
    const tariff = TARIFFS.find((entry) => entry.id === this.draft!.tariff_id)!;
    return {
      ok: true,
      rows: {
        "New tariff": tariff.name,
        "Starts on": shortDate(this.draft.effective_date),
        "Unit price": `€${tariff.unit_price_eur_per_kwh.toFixed(3)} per kWh`,
        "Standing charge": `€${tariff.standing_charge_eur_per_month.toFixed(2)} per month`,
        "Contract length": tariff.contract_months ? `${tariff.contract_months} months` : "No minimum",
        [`Yearly cost at ${grouped(this.annualKwh())} kWh`]: `€${this.yearlyCost(tariff.id)}, now €${this.yearlyCost(this.contract.tariff_id)}`,
      },
    };
  }

  submitTariffChange(input: { draft_id: string }) {
    const check = this.checkTariffChange(input.draft_id);
    if (!check.ok) return check;
    this.draft!.state = "signed";
    return { ok: true, confirmation: this.nextId("signed"), ...plainCopy(this.draft!) };
  }

  requestMultisiteOffer(input: { sites: OfferSite[] }): OfferRequest | Refusal {
    if (input.sites.length < 2) return refuse("An offer needs at least two sites.", "sites");
    const labels = input.sites.map((site) => site.label.trim());
    if (labels.some((label) => !label)) return refuse("Each site needs a label.", "sites");
    if (input.sites.some((site) => !(site.annual_kwh > 0))) return refuse("Each site needs a yearly usage above 0 kWh.", "sites");
    const offer: OfferRequest = {
      undo_token: this.nextId("offer"),
      sites: input.sites.map((site, i) => ({ label: labels[i]!, annual_kwh: site.annual_kwh })),
      total_annual_kwh: input.sites.reduce((sum, site) => sum + site.annual_kwh, 0),
      status: "ready for review",
    };
    this.offers.push(offer);
    return plainCopy(offer);
  }

  /** Undo a pending reading, an unsigned draft or an offer request. */
  undo(token: string): boolean {
    const count = this.pendingReadings.length + this.offers.length;
    this.pendingReadings = this.pendingReadings.filter((reading) => reading.undo_token !== token);
    this.offers = this.offers.filter((offer) => offer.undo_token !== token);
    if (this.draft?.draft_id === token && this.draft.state === "draft") {
      this.draft = null;
      return true;
    }
    return this.pendingReadings.length + this.offers.length < count;
  }

  /** The only data another site can read. */
  shareAnnualUsage(): { annual_kwh: number } {
    return { annual_kwh: this.annualKwh() };
  }

  annualKwh(): number {
    return this.readings().reduce((sum, reading) => sum + reading.kwh, 0);
  }

  earliestChange(): string {
    return isoDate(addDays(this.now(), this.contract.notice_days));
  }

  /** What a tariff costs this customer in a year, such as "1,210.61". */
  private yearlyCost(tariffId: string): string {
    const cost = this.estimateCost({ monthly_kwh: this.annualKwh() / 12, tariff_ids: [tariffId] })[0]!;
    return cost.eur_per_year.toLocaleString("en-US", { minimumFractionDigits: 2 });
  }

  private changeProblem(tariffId: string, date: string): Refusal | null {
    if (this.draft?.state === "signed") return refuse("A tariff change is already signed.");
    if (!TARIFFS.some((tariff) => tariff.id === tariffId)) return refuse("There is no such tariff.", "tariff_id");
    if (tariffId === this.contract.tariff_id) return refuse("This is already the current tariff.", "tariff_id");
    if (!parseIsoDate(date)) return refuse("The start date is not a valid date.", "effective_date");
    const earliest = this.earliestChange();
    const latest = isoDate(addDays(this.now(), MAX_CHANGE_DAYS));
    if (date < earliest || date > latest) return refuse(`The change can start between ${shortDate(earliest)} and ${shortDate(latest)}.`, "effective_date");
    return null;
  }

  private nextId(kind: string): string {
    this.counter += 1;
    return `demo-${kind}-${this.counter}`;
  }
}
