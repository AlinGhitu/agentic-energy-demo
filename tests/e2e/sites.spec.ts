import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { ask, openWithKey, scriptModel, type Reply } from "./scripted-model";

const SUPPLIER = "http://127.0.0.1:8080/";
const INSTALLER = "http://localhost:8081/";

const inDays = (days: number) => {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
  return day.toISOString().slice(0, 10);
};

test("a tariff question reads the site's own figures and lands in the log", async ({ page }) => {
  const requests = await scriptModel(page, [
    { tool: "tariff_agent", args: { request: "Cheapest tariff at 300 kWh a month?" } },
    { tool: "website_estimate_cost", args: { monthly_kwh: 300 } },
    { text: "Steady 12 at 87.10 EUR a month." },
    { text: "Steady 12 is cheapest, at €87.10 a month." },
  ]);
  await openWithKey(page, SUPPLIER);
  await ask(page, "Which tariff is cheapest at 300 kWh a month?");
  await expect(page.locator("#ns-msgs")).toContainText("Steady 12 is cheapest");
  await expect(page.getByTestId("log-entry")).toContainText("estimate_cost (read)");
  expect(JSON.stringify(requests[2]!.messages)).toContain("87.1");
});

const switchReplies: Reply[] = [
  { tool: "contract_agent", args: { request: "Prepare and sign the green tariff." } },
  { tool: "website_prepare_tariff_change", args: { tariff_id: "green-12", effective_date: inDays(20) } },
  { tool: "website_submit_tariff_change", args: (result) => ({ draft_id: /demo-draft-\d+/.exec(result)![0] }) },
  { text: "Finished." },
  { text: "That is what happened." },
];

for (const [button, state] of [["Don't sign", "draft, not signed"], ["Sign the change", "signed"]] as const) {
  test(`a tariff change waits for the visitor: ${button}`, async ({ page }) => {
    await scriptModel(page, switchReplies);
    await openWithKey(page, SUPPLIER);
    await ask(page, "Switch me to the green tariff and sign it.");
    const dialog = page.getByRole("dialog", { name: "Sign this tariff change?" });
    await expect(dialog).toContainText("Green Wind 12");
    await expect(page.getByTestId("change-draft")).toContainText("draft, not signed");
    await dialog.getByRole("button", { name: button, exact: true }).click();
    await expect(page.locator("#ns-msgs")).toContainText("That is what happened.");
    await expect(page.getByTestId("change-draft")).toContainText(state);
  });
}

test("the installer gets the yearly usage from the supplier, only after consent", async ({ page }) => {
  const contacted: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(SUPPLIER)) contacted.push(request.url());
  });
  const requests = await scriptModel(page, [
    { tool: "energy_supplier", args: { request: "What was the annual electricity usage in kWh? Only that number is needed." } },
    { tool: "website_share_annual_usage", args: {} },
    { text: "4090 kWh." },
    { tool: "sizing_agent", args: { request: "4090 kWh a year" } },
    { tool: "website_estimate_system_size", args: { annual_kwh: 4090 } },
    { text: "3.4 to 4.1 kWp, demo estimate." },
    { text: "You need about 3.4 to 4.1 kWp. This is a demo estimate." },
  ]);
  await openWithKey(page, INSTALLER);
  await ask(page, "What system size do I need?");
  const card = page.locator(".ns-consent");
  await expect(card).toContainText("Demo Energy Supplier");
  await expect(card).toContainText("annual electricity usage in kWh");
  expect(contacted).toEqual([]);
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(page.locator("#ns-msgs")).toContainText("3.4 to 4.1 kWp");
  // What the supplier's agent saw is exactly the one shared field.
  const shared = requests[2]!.messages.findLast((message) => message.role === "tool")!.content!;
  expect(JSON.parse(shared).result).toEqual({ annual_kwh: 4090 });
  expect(requests[1]!.tools!.map((tool) => tool.function.name).filter((name) => name.startsWith("website_"))).toEqual(["website_share_annual_usage"]);
});

test("declining sends nothing to the supplier", async ({ page }) => {
  const contacted: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(SUPPLIER)) contacted.push(request.url());
  });
  const requests = await scriptModel(page, [
    { tool: "energy_supplier", args: { request: "What was the annual electricity usage in kWh?" } },
    { text: "I did not contact your supplier. What is your yearly usage in kWh?" },
  ]);
  await openWithKey(page, INSTALLER);
  await ask(page, "What system size do I need?");
  await page.locator(".ns-consent").getByRole("button", { name: "Decline" }).click();
  await expect(page.locator("#ns-msgs")).toContainText("What is your yearly usage in kWh?");
  expect(contacted).toEqual([]);
  expect(JSON.stringify(requests[1]!.messages)).toContain("The user declined");
});

test("an unreachable supplier is reported to the agent", async ({ page }) => {
  await page.route(`${SUPPLIER}**`, (route) => route.abort());
  const requests = await scriptModel(page, [
    { tool: "energy_supplier", args: { request: "What was the annual electricity usage in kWh?" } },
    { text: "Your supplier did not answer. What is your yearly usage?" },
  ]);
  await openWithKey(page, INSTALLER);
  await ask(page, "What system size do I need?");
  await page.locator(".ns-consent").getByRole("button", { name: "Allow", exact: true }).click();
  await expect(page.locator("#ns-msgs")).toContainText("Your supplier did not answer.");
  expect(JSON.stringify(requests[1]!.messages)).toContain("Error from");
});

for (const url of [SUPPLIER, INSTALLER]) {
  test(`${url} has no CSP violation and no WCAG A or AA finding`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto(url);
    await expect(page.locator("#assistant-status")).toContainText("needs your AI provider key");
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
    expect(errors).toEqual([]);
  });
}
