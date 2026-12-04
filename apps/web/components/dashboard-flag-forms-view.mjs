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
    {
      className: "dashboard-flag-edit",
      key: `${flag.name}|${flag.description ?? ""}`,
    },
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
  confirming,
  onRequestConfirmation,
  onCancelConfirmation,
}) {
  if (!confirming) {
    return h(
      "div",
      { className: "dashboard-archive-form" },
      h(
        "button",
        {
          className: "dashboard-danger-submit",
          disabled: presentation.buttonDisabled,
          onClick: onRequestConfirmation,
          type: "button",
        },
        "Archive flag",
      ),
      feedbackElement(presentation.feedback),
    );
  }

  return h(
    "form",
    {
      action: formAction,
      "aria-describedby": `flag-archive-confirmation-${flagKey}`,
      className: "dashboard-archive-form dashboard-archive-confirmation",
    },
    h(
      "p",
      {
        className: "dashboard-help",
        id: `flag-archive-confirmation-${flagKey}`,
      },
      getFlagArchiveConfirmationMessage(flagKey),
    ),
    h(
      "div",
      { className: "dashboard-archive-confirm-actions" },
      h(
        "button",
        {
          autoFocus: true,
          className: "dashboard-danger-submit",
          disabled: presentation.buttonDisabled,
          type: "submit",
        },
        presentation.buttonDisabled ? presentation.buttonLabel : "Confirm archive",
      ),
      h(
        "button",
        {
          className: "dashboard-secondary-submit",
          disabled: presentation.buttonDisabled,
          onClick: onCancelConfirmation,
          type: "button",
        },
        "Cancel",
      ),
    ),
    feedbackElement(presentation.feedback),
  );
}
