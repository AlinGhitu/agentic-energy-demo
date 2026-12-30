// Everything here is invented. No real customer, tariff or meter.
export interface Tariff {
  id: string;
  name: string;
  unit_price_eur_per_kwh: number;
  standing_charge_eur_per_month: number;
  contract_months: number;
  green: boolean;
}

export const TARIFFS: Tariff[] = [
  { id: "flex", name: "Everyday Flex", unit_price_eur_per_kwh: 0.285, standing_charge_eur_per_month: 6.9, contract_months: 0, green: false },
  { id: "fixed-12", name: "Steady 12", unit_price_eur_per_kwh: 0.262, standing_charge_eur_per_month: 8.5, contract_months: 12, green: false },
  { id: "green-12", name: "Green Wind 12", unit_price_eur_per_kwh: 0.269, standing_charge_eur_per_month: 9.2, contract_months: 12, green: true },
  { id: "plus-12", name: "High Use 12", unit_price_eur_per_kwh: 0.239, standing_charge_eur_per_month: 16.5, contract_months: 12, green: false },
];

export const METER = { id: "DEMO-METER-1", type: "electricity", status: "active", last_index_kwh: 4120 };

export const CONTRACT = {
  id: "DEMO-CONTRACT-1",
  tariff_id: "flex",
  start: "2025-03-01",
  end: null as string | null,
  notice_days: 14,
};

/**
 * kWh by calendar month, January first. February is the unusual month the assistant
 * should find. Any 12 months in a row add up to the same 4,090 kWh.
 */
export const KWH_BY_MONTH = [410, 640, 350, 300, 265, 250, 275, 270, 260, 300, 350, 420];
