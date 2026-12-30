import { grouped, NO_INPUT, shortDate, type ActionDefinition, type DialogWords, type Summaries } from "@demo/core";
import type { Installer } from "./installer";

export const SURVEY_DIALOG: DialogWords = {
  title: "Book this survey?",
  sentence: "We will book the visit below. You cannot cancel it on this page.",
  confirm: "Book the survey",
  decline: "Don't book",
};

/** Every action the page offers its agents. Effects are fixed here, never by a model. */
export function installerActions(installer: Installer): ActionDefinition[] {
  return [
    {
      name: "get_installer_info",
      description: "Read today's date, the services, the days a survey can be booked, any booked survey and the link to the partner energy supplier's page.",
      effect: "read",
      inputSchema: NO_INPUT,
      execute: () => installer.info(),
    },
    {
      name: "estimate_system_size",
      description: "Work out a rough system size in kWp and number of panels for a yearly usage, and show them on the page. Use it for every size instead of calculating.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["annual_kwh"],
        properties: { annual_kwh: { type: "number", minimum: 1, maximum: 1000000, description: "Yearly usage in kWh, from the visitor or the supplier." } },
      },
      execute: (args) => installer.showEstimate(args, "assistant"),
    },
    {
      name: "request_site_survey",
      description: "Book a site survey. It cannot be undone, and the browser asks the visitor first. Call it only when the visitor asks to book.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["preferred_date", "contact_label"],
        properties: {
          preferred_date: { type: "string", format: "date", description: "A weekday inside the bookable days from website_get_installer_info." },
          contact_label: { type: "string", minLength: 1, maxLength: 60, description: "A nickname for the visit, such as Blue house. Never an address, email or phone number." },
        },
      },
      execute: (args) => installer.requestSiteSurvey(args),
    },
  ];
}

/** The page's log in the visitor's words. */
export const SUMMARIES: Summaries = {
  get_installer_info: () => "Read the services and the days a survey can be booked.",
  estimate_system_size: (args, size) => `Estimated ${size.kwp_from} to ${size.kwp_to} kWp for ${grouped(args.annual_kwh)} kWh a year.`,
  request_site_survey: (_args, survey) => `Booked a survey for ${shortDate(survey.preferred_date)} (${survey.contact_label}).`,
};
