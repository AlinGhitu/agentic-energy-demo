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
  await expect(page.getByTestId("log-entry")).toContainText("Compared tariff costs at 300 kWh a month.");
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
  await expect(page.getByRole("status").filter({ hasText: "kWp" })).toContainText("For 4,090 kWh a year, filled in by the assistant");
  await expect(page.getByLabel("Yearly usage in kWh")).toHaveValue("4090");
  await expect(page.getByTestId("log-entry").last()).toContainText("Asked Demo Energy Supplier, with your permission");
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
  await expect(page.getByTestId("log-entry")).toContainText("Sent nothing to Demo Energy Supplier, because you declined.");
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

test("the focus follows each result on the portal", async ({ page }) => {
  await page.goto(SUPPLIER);
  await page.getByLabel("Meter reading in kWh").fill("4000");
  await page.getByRole("button", { name: "Submit reading" }).click();
  await expect(page.getByLabel("Meter reading in kWh")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Meter reading in kWh")).toHaveAccessibleDescription(/Last reading: 4,120 kWh.*already showed/);
  await page.getByLabel("Meter reading in kWh").fill("4210");
  await page.getByRole("button", { name: "Submit reading" }).click();
  await expect(page.getByTestId("pending-reading").locator(".result")).toBeFocused();
  await page.getByRole("button", { name: "Undo reading" }).click();
  await expect(page.getByLabel("Meter reading in kWh")).toBeFocused();
  await page.getByRole("button", { name: "Prepare change" }).click();
  await expect(page.getByTestId("change-draft").locator(".result")).toBeFocused();
  await page.getByRole("button", { name: "Review and sign" }).click();
  await page.getByRole("button", { name: "Sign the change" }).click();
  await expect(page.getByTestId("change-draft").locator(".result")).toBeFocused();
  await expect(page.getByTestId("change-draft")).toContainText("signed");
});

test("an example question fills the chat box and sends nothing", async ({ page }) => {
  const requests = await scriptModel(page, []);
  await openWithKey(page, SUPPLIER);
  await page.getByRole("button", { name: "Which tariff is cheapest for me?" }).click();
  await expect(page.locator("#ns-input")).toBeFocused();
  await expect(page.locator("#ns-input")).toHaveValue("Which tariff is cheapest for me?");
  await expect(page.locator("#ns-input")).toBeInViewport();
  await page.goto(INSTALLER);
  await page.locator("#ns-input").waitFor();
  await page.getByRole("link", { name: "Ask my supplier" }).click();
  await expect(page.locator("#ns-input")).toBeFocused();
  await expect(page.locator("#ns-input")).toHaveValue(/What system size do I need/);
  expect(requests).toEqual([]);
});

test("the meter shows the yearly usage and links to the example", async ({ page }) => {
  await page.goto(SUPPLIER);
  await expect(page.getByRole("img", { name: "4,090 kilowatt hours" })).toHaveText(/04090\s*kWh/);
  await expect(page.getByRole("heading", { name: "Steady 12 would cost you €75 less a year" })).toBeVisible();
  await page.locator(".ask-box").getByRole("link", { name: "See a recorded example" }).click();
  await expect(page).toHaveURL(`${INSTALLER}#example`);
  await expect(page.getByRole("heading", { name: /Recorded example/ })).toBeInViewport();
});

test("a phone shows the whole tariff table and keeps kWh beside the meter", async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(SUPPLIER);
    const hidden = await page.getByRole("region", { name: "Tariff comparison" }).evaluate((box) => box.scrollWidth - box.clientWidth);
    expect(hidden).toBe(0);
    const [wheels, unit] = [await page.locator(".wheels").boundingBox(), await page.locator(".unit").boundingBox()];
    expect(unit!.x).toBeGreaterThan(wheels!.x + wheels!.width);
    expect(unit!.x + unit!.width).toBeLessThan(width - 32);
  }
});

for (const [url, agents] of [[SUPPLIER, 4], [INSTALLER, 3]] as const) {
  test(`${url} shows every agent and tool in full in the developer view`, async ({ page }) => {
    await page.goto(url);
    await page.locator("#agent-app .ns-devtoggle").click();
    const graph = page.locator("#ns-graph");
    await expect(graph).toBeInViewport();
    await expect(graph.locator(".ns-tbox.agent")).toHaveCount(agents);
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const hidden = await page.locator(".ns-dev").evaluate((view) => {
        // A box that scrolls or clips would hide a part. The log at the end must show too.
        const boxes = [view, ...view.querySelectorAll("#ns-graph, #ns-log, .ns-tbox")];
        const clipped = boxes.filter((box) => box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1);
        return { clipped: clipped.map((box) => box.textContent), page: document.documentElement.scrollWidth - innerWidth };
      });
      expect(hidden).toEqual({ clipped: [], page: 0 });
    }
    const { violations } = await new AxeBuilder({ page }).include(".ns-dev").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });
}

test("the roof is redrawn from the size form and stays the same size", async ({ page }) => {
  await page.goto(INSTALLER);
  const roof = page.locator("#roof");
  await expect(roof).toContainText("Example: 8 to 10 panels for 4,090 kWh a year.");
  await expect(roof.locator("[data-panel=solid]")).toHaveCount(8);
  await expect(roof.locator("[data-panel=outline]")).toHaveCount(2);
  const before = await roof.boundingBox();
  await page.getByRole("link", { name: "Type my usage instead" }).click();
  await expect(page.getByLabel("Yearly usage in kWh")).toBeFocused();
  await page.getByLabel("Yearly usage in kWh").fill("8000");
  await page.getByRole("button", { name: "Estimate size" }).click();
  await expect(roof).toContainText("Your estimate: 16 to 19 panels");
  await expect(roof.locator("[data-panel=solid]")).toHaveCount(16);
  await page.getByLabel("Yearly usage in kWh").fill("60000");
  await page.getByRole("button", { name: "Estimate size" }).click();
  await expect(roof).toContainText("114 to 137 panels");
  await expect(roof.locator("[data-panel=solid]")).toHaveCount(40);
  const after = await roof.boundingBox();
  expect(after?.height).toBe(before?.height);
});

test("the focus moves to the booked survey", async ({ page }) => {
  await page.goto(INSTALLER);
  let days = 7;
  while ([0, 6].includes(new Date(`${inDays(days)}T12:00`).getDay())) days += 1;
  await page.getByLabel("Survey date").fill(inDays(days));
  await page.getByLabel("Name for this visit").fill("Blue house");
  await page.getByRole("button", { name: "Book survey" }).click();
  await page.getByRole("button", { name: "Book the survey" }).click();
  await expect(page.getByTestId("booked-survey")).toBeFocused();
});

for (const url of [SUPPLIER, INSTALLER]) {
  for (const width of [320, 390]) {
    test(`${url} does not jump while it loads at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      // Slow scripts and slower fonts, so the page is painted before either arrives.
      for (const [files, delay] of [["**/*.js", 300], ["**/*.woff2", 1500]] as const) {
        await page.route(files, async (route) => {
          await new Promise((resolve) => setTimeout(resolve, delay));
          await route.continue();
        });
      }
      await page.goto(url);
      await expect(page.locator("#assistant-status")).toContainText("add your AI provider key");
      await page.evaluate(() => document.fonts.ready);
      const shift = await page.evaluate(() => new Promise<number>((resolve) => {
        let total = 0;
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) total += (entry as unknown as { value: number }).value;
        });
        observer.observe({ type: "layout-shift", buffered: true });
        setTimeout(() => resolve(total), 500);
      }));
      expect(shift).toBeLessThan(0.1);
    });
  }

  test(`${url} explains its privacy and deletes what it saved`, async ({ page }) => {
    await scriptModel(page, []);
    await openWithKey(page, url);
    // A slow script, so the click below comes before the button works.
    await page.route("**/PrivacyNotice*.js", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      await route.continue();
    });
    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy notice" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy notice");
    const saved = () => page.evaluate(() => [...Object.values(localStorage), ...Object.values(sessionStorage), document.cookie].join());
    expect(await saved()).toContain("scripted_stand_in_key");
    await page.getByRole("button", { name: "Delete saved data" }).click();
    await expect(page.getByRole("status")).toContainText("Deleted.");
    expect(await saved()).not.toContain("scripted_stand_in_key");
    await page.getByRole("link", { name: "Back to the site" }).click();
    await expect(page.locator("#assistant-status")).toContainText("add your AI provider key");
  });

  test(`${url} has no CSP violation and no WCAG A or AA finding`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.goto(url);
    await expect(page.locator("#assistant-status")).toContainText("add your AI provider key");
    const findings = async () => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`);
    };
    expect(await findings()).toEqual([]);
    const response = await page.goto(new URL("/privacy/", url).href);
    expect(response!.headers()["content-security-policy"]).toContain("script-src 'self'");
    expect(await findings()).toEqual([]);
    expect(errors).toEqual([]);
  });
}
