import { createElement as h } from "react";

import { getFlagArchiveConfirmationMessage } from "../lib/feature-dashboard-mutations.mjs";

function feedbackElement(feedback) {
  if (!feedback) return null;
  return h(
    "p",
    { className: feedback.className, role: feedback.role },
    feedback.message,
  );
}

export function FeatureFlagEditFormView({ flag, formAction, presentation }) {
  return h(
    "details",
    { className: "dashboard-flag-edit" },
    h("summary", null, "Edit details"),
    h(
      "form",
      { action: formAction, className: "dashboard-form" },
      h(
        "label",
        { className: "dashboard-field" },
        h("span", null, "Display name"),
        h("input", {
          autoComplete: "off",
          defaultValue: flag.name,
          maxLength: 120,
          name: "name",
          required: true,
        }),
      ),
      h(
        "label",
        { className: "dashboard-field" },
        h(
          "span",
          null,
          "Description ",
          h("span", { className: "dashboard-optional" }, "(optional)"),
        ),
        h("textarea", {
          defaultValue: flag.description ?? "",
          maxLength: 2_000,
          name: "description",
          rows: 3,
        }),
      ),
      h(
        "small",
        { className: "dashboard-help" },
        "The flag key is immutable after creation.",
      ),
      feedbackElement(presentation.feedback),
      h(
        "button",
        {
          className: "dashboard-submit",
          disabled: presentation.buttonDisabled,
          type: "submit",
        },
        presentation.buttonLabel,
      ),
    ),
  );
}

export function FeatureFlagArchiveFormView({
  flagKey,
  formAction,
  presentation,
  confirmArchive,
}) {
  return h(
    "form",
    {
      action: formAction,
      className: "dashboard-archive-form",
      onSubmit: (event) => {
        if (!confirmArchive(getFlagArchiveConfirmationMessage(flagKey))) {
          event.preventDefault();
        }
      },
    },
    h(
      "button",
      {
        className: "dashboard-danger-submit",
        disabled: presentation.buttonDisabled,
        type: "submit",
      },
      presentation.buttonLabel,
    ),
    feedbackElement(presentation.feedback),
  );
}
