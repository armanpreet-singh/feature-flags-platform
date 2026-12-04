import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import {
  parseFeatureFlagInput,
  parseFeatureFlagUpdateInput,
  parseProjectInput,
  slugifyProjectName,
} from "../lib/feature-dashboard-input.mjs";
import {
  getDashboardActionPresentation,
  getFlagArchiveConfirmationMessage,
  getFlagArchiveRedirectUrl,
  performArchiveFlagMutation,
  performUpdateFlagMutation,
} from "../lib/feature-dashboard-mutations.mjs";
import {
  FeatureFlagArchiveFormView,
  FeatureFlagEditFormView,
} from "../components/dashboard-flag-forms-view.mjs";

class TestFeatureApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function createFormData(values) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) formData.set(key, value);
  }
  return formData;
}

test("project slug suggestion normalizes accents and punctuation", () => {
  assert.equal(slugifyProjectName("Café & Checkout V2"), "cafe-checkout-v2");
});

test("project input trims values and normalizes a slug", () => {
  assert.deepEqual(
    parseProjectInput({ name: "  Web   Checkout ", slug: "Web-Checkout" }),
    {
      success: true,
      data: { name: "Web Checkout", slug: "web-checkout" },
    },
  );
});

test("project input rejects caller-supplied organization ownership", () => {
  assert.equal(
    parseProjectInput({
      name: "Checkout",
      slug: "checkout",
      organizationId: "another-organization",
    }).success,
    false,
  );
});

test("project input rejects malformed names and slugs", () => {
  assert.equal(parseProjectInput({ name: " ", slug: "checkout" }).success, false);
  assert.equal(parseProjectInput({ name: "Checkout", slug: "bad--slug" }).success, false);
  assert.equal(parseProjectInput({ name: "Checkout", slug: "bad/slug" }).success, false);
  assert.equal(parseProjectInput(null).success, false);
});

test("feature flag input normalizes a key and converts an empty description to null", () => {
  assert.deepEqual(
    parseFeatureFlagInput({
      key: "  New-Checkout ",
      name: "  New   checkout ",
      description: "   ",
    }),
    {
      success: true,
      data: { key: "new-checkout", name: "New checkout", description: null },
    },
  );
});

test("feature flag input accepts a description and rejects ownership overrides", () => {
  assert.deepEqual(
    parseFeatureFlagInput({
      key: "checkout-v2",
      name: "Checkout v2",
      description: "A gradual checkout redesign.",
    }),
    {
      success: true,
      data: {
        key: "checkout-v2",
        name: "Checkout v2",
        description: "A gradual checkout redesign.",
      },
    },
  );

  assert.equal(
    parseFeatureFlagInput({
      key: "checkout-v2",
      name: "Checkout v2",
      projectId: "another-project",
    }).success,
    false,
  );
});

test("feature flag input rejects malformed keys, names and overlong descriptions", () => {
  assert.equal(
    parseFeatureFlagInput({ key: "bad key", name: "Flag", description: "" }).success,
    false,
  );
  assert.equal(
    parseFeatureFlagInput({ key: "valid-key", name: " ", description: "" }).success,
    false,
  );
  assert.equal(
    parseFeatureFlagInput({
      key: "valid-key",
      name: "Flag",
      description: "x".repeat(2_001),
    }).success,
    false,
  );
});

test("feature flag update trims metadata and clears an empty description", () => {
  assert.deepEqual(
    parseFeatureFlagUpdateInput({
      name: "  New   checkout   flow ",
      description: "   ",
    }),
    {
      success: true,
      data: { name: "New checkout flow", description: null },
    },
  );
});

test("feature flag update supports a description-only change and explicit null", () => {
  assert.deepEqual(parseFeatureFlagUpdateInput({ description: null }), {
    success: true,
    data: { description: null },
  });
  assert.deepEqual(parseFeatureFlagUpdateInput({ name: "Checkout v2" }), {
    success: true,
    data: { name: "Checkout v2" },
  });
});

test("feature flag update rejects empty, immutable and ownership fields", () => {
  assert.equal(parseFeatureFlagUpdateInput({}).success, false);
  assert.equal(parseFeatureFlagUpdateInput({ key: "new-key" }).success, false);
  assert.equal(
    parseFeatureFlagUpdateInput({ name: "Flag", projectId: "another-project" }).success,
    false,
  );
  assert.equal(parseFeatureFlagUpdateInput({ name: " " }).success, false);
  assert.equal(
    parseFeatureFlagUpdateInput({ description: "x".repeat(2_001) }).success,
    false,
  );
  assert.equal(parseFeatureFlagUpdateInput({ description: 42 }).success, false);
});

test("update mutation validates metadata, updates the existing flag and revalidates dashboard", async () => {
  const calls = [];
  const revalidated = [];
  const result = await performUpdateFlagMutation({
    projectId: "project-1",
    flagId: "flag-1",
    formData: createFormData({ name: "  Checkout   V2 ", description: " Details " }),
    updateFlag: async (...args) => calls.push(args),
    FeatureApiError: TestFeatureApiError,
    revalidate: (path) => revalidated.push(path),
  });

  assert.deepEqual(result, {
    status: "success",
    message: "Feature flag details updated.",
    resourceId: "flag-1",
  });
  assert.deepEqual(calls, [["project-1", "flag-1", { name: "Checkout V2", description: "Details" }]]);
  assert.deepEqual(revalidated, ["/dashboard"]);
});

test("invalid update form input does not call the API or revalidate", async () => {
  let called = false;
  const revalidated = [];
  const result = await performUpdateFlagMutation({
    projectId: "project-1",
    flagId: "flag-1",
    formData: createFormData({ name: " " }),
    updateFlag: async () => { called = true; },
    FeatureApiError: TestFeatureApiError,
    revalidate: (path) => revalidated.push(path),
  });

  assert.equal(result.status, "error");
  assert.equal(called, false);
  assert.deepEqual(revalidated, []);
});

test("update mutation maps authorization, API and unexpected errors", async () => {
  const cases = [
    [new TestFeatureApiError("Forbidden", 403), "Only organization owners and admins can update feature flag details."],
    [new TestFeatureApiError("Flag not found.", 404), "Flag not found."],
    [new TestFeatureApiError("Database connection string secret", 500), "The feature flag details could not be updated. Try again."],
    [new Error("internal detail"), "The feature flag details could not be updated. Try again."],
  ];

  for (const [error, expectedMessage] of cases) {
    const result = await performUpdateFlagMutation({
      projectId: "project-1",
      flagId: "flag-1",
      formData: createFormData({ name: "Checkout" }),
      updateFlag: async () => { throw error; },
      FeatureApiError: TestFeatureApiError,
      revalidate: () => assert.fail("failed updates must not revalidate"),
    });
    assert.deepEqual(result, { status: "error", message: expectedMessage });
  }
});

test("archive mutation archives through the API and revalidates dashboard", async () => {
  const calls = [];
  const revalidated = [];
  const result = await performArchiveFlagMutation({
    projectId: "project-1",
    flagId: "flag-1",
    archiveFlag: async (...args) => calls.push(args),
    FeatureApiError: TestFeatureApiError,
    revalidate: (path) => revalidated.push(path),
  });

  assert.deepEqual(result, {
    status: "success",
    message: "Feature flag archived.",
    resourceId: "flag-1",
  });
  assert.deepEqual(calls, [["project-1", "flag-1"]]);
  assert.deepEqual(revalidated, ["/dashboard"]);
});

test("archive mutation maps authorization, API and unexpected errors", async () => {
  const cases = [
    [new TestFeatureApiError("Forbidden", 403), "Only organization owners and admins can archive feature flags."],
    [new TestFeatureApiError("Flag not found.", 404), "Flag not found."],
    [new TestFeatureApiError("Database connection string secret", 500), "The feature flag could not be archived. Try again."],
    [new Error("internal detail"), "The feature flag could not be archived. Try again."],
  ];

  for (const [error, expectedMessage] of cases) {
    const result = await performArchiveFlagMutation({
      projectId: "project-1",
      flagId: "flag-1",
      archiveFlag: async () => { throw error; },
      FeatureApiError: TestFeatureApiError,
      revalidate: () => assert.fail("failed archives must not revalidate"),
    });
    assert.deepEqual(result, { status: "error", message: expectedMessage });
  }
});

test("flag management form presentation covers pending, success and error states", () => {
  const pending = getDashboardActionPresentation(
    { status: "idle", message: "" },
    true,
    { pending: "Saving…", ready: "Save" },
  );
  assert.deepEqual(pending, {
    buttonDisabled: true,
    buttonLabel: "Saving…",
    feedback: null,
  });

  const success = getDashboardActionPresentation(
    { status: "success", message: "Saved." },
    false,
    { pending: "Saving…", ready: "Save" },
  );
  assert.deepEqual(success, {
    buttonDisabled: false,
    buttonLabel: "Save",
    feedback: { message: "Saved.", role: "status", className: "auth-notice" },
  });

  const failure = getDashboardActionPresentation(
    { status: "error", message: "Not allowed." },
    false,
    { pending: "Saving…", ready: "Save" },
  );
  assert.deepEqual(failure.feedback, {
    message: "Not allowed.",
    role: "alert",
    className: "auth-error",
  });
});

test("archive confirmation names the flag and explains retained history", () => {
  const message = getFlagArchiveConfirmationMessage("checkout-v2");
  assert.match(message, /checkout-v2/);
  assert.match(message, /key remains reserved/);
  assert.match(message, /configuration history is retained/);
});

test("edit form view renders immutable-key guidance, values and disabled pending feedback", () => {
  const markup = renderToStaticMarkup(
    FeatureFlagEditFormView({
      flag: { id: "flag-1", name: "Checkout", description: "Existing details" },
      formAction: "/dashboard",
      presentation: getDashboardActionPresentation(
        { status: "idle", message: "" },
        true,
        { pending: "Saving details…", ready: "Save details" },
      ),
    }),
  );

  assert.match(markup, /value="Checkout"/);
  assert.match(markup, /Existing details/);
  assert.match(markup, /flag key is immutable/i);
  assert.match(markup, /<button[^>]*disabled=""/);
  assert.match(markup, /Saving details…/);
});

test("edit form view renders success and error feedback with accessible roles", () => {
  const successMarkup = renderToStaticMarkup(
    FeatureFlagEditFormView({
      flag: { id: "flag-1", name: "Checkout", description: null },
      formAction: "/dashboard",
      presentation: getDashboardActionPresentation(
        { status: "success", message: "Saved." },
        false,
        { pending: "Saving…", ready: "Save details" },
      ),
    }),
  );
  assert.match(successMarkup, /role="status"/);
  assert.match(successMarkup, /Saved\./);

  const errorMarkup = renderToStaticMarkup(
    FeatureFlagEditFormView({
      flag: { id: "flag-1", name: "Checkout", description: null },
      formAction: "/dashboard",
      presentation: getDashboardActionPresentation(
        { status: "error", message: "Not allowed." },
        false,
        { pending: "Saving…", ready: "Save details" },
      ),
    }),
  );
  assert.match(errorMarkup, /role="alert"/);
  assert.match(errorMarkup, /Not allowed\./);
});

test("archive view requires a separate confirmation step before attaching the server action", () => {
  let requested = 0;
  const firstStep = FeatureFlagArchiveFormView({
    flagKey: "checkout-v2",
    formAction: async () => assert.fail("server action must not be attached before confirmation"),
    presentation: getDashboardActionPresentation(
      { status: "idle", message: "" },
      false,
      { pending: "Archiving…", ready: "Archive flag" },
    ),
    confirming: false,
    onRequestConfirmation: () => { requested += 1; },
    onCancelConfirmation: () => assert.fail("cancel is not shown yet"),
  });

  assert.equal(firstStep.type, "div");
  assert.equal(firstStep.props.action, undefined);
  const firstButton = firstStep.props.children[0];
  assert.equal(firstButton.props.type, "button");
  assert.equal(firstButton.props.children, "Archive flag");
  firstButton.props.onClick();
  assert.equal(requested, 1);
});

test("archive confirmation stage warns about retained history and exposes the server action only after the second step", () => {
  const formAction = "/dashboard";
  let canceled = 0;
  const secondStep = FeatureFlagArchiveFormView({
    flagKey: "checkout-v2",
    formAction,
    presentation: getDashboardActionPresentation(
      { status: "error", message: "Forbidden." },
      false,
      { pending: "Archiving…", ready: "Archive flag" },
    ),
    confirming: true,
    onRequestConfirmation: () => assert.fail("confirmation is already open"),
    onCancelConfirmation: () => { canceled += 1; },
  });

  assert.equal(secondStep.type, "form");
  assert.equal(secondStep.props.action, formAction);
  const markup = renderToStaticMarkup(secondStep);
  assert.match(markup, /checkout-v2/);
  assert.match(markup, /key remains reserved/);
  assert.match(markup, /configuration history is retained/);
  assert.match(markup, /role="alert"/);
  assert.match(markup, /Forbidden\./);

  const buttons = secondStep.props.children[1].props.children;
  assert.equal(secondStep.props["aria-describedby"], buttons.length ? "flag-archive-confirmation-checkout-v2" : undefined);
  assert.equal(secondStep.props.children[0].props.id, "flag-archive-confirmation-checkout-v2");
  assert.equal(buttons[0].props.type, "submit");
  assert.equal(buttons[0].props.autoFocus, true);
  assert.equal(buttons[0].props.children, "Confirm archive");
  assert.equal(buttons[1].props.type, "button");
  buttons[1].props.onClick();
  assert.equal(canceled, 1);
});

test("successful API mutations keep success state when revalidation fails", async () => {
  let apiCalls = 0;
  const submitted = [];
  const logged = [];
  const originalConsoleError = console.error;
  console.error = (...args) => logged.push(args);

  try {
    const updateResult = await performUpdateFlagMutation({
      projectId: "project-1",
      flagId: "flag-1",
      formData: createFormData({ description: "Only the description changed." }),
      updateFlag: async (...args) => { apiCalls += 1; submitted.push(args); },
      FeatureApiError: TestFeatureApiError,
      revalidate: () => { throw new Error("cache refresh failed"); },
    });
    assert.deepEqual(updateResult, {
      status: "success",
      message: "Feature flag details updated.",
      resourceId: "flag-1",
    });
    assert.equal(apiCalls, 1);
    assert.deepEqual(submitted, [["project-1", "flag-1", { description: "Only the description changed." }]]);

    const archiveResult = await performArchiveFlagMutation({
      projectId: "project-1",
      flagId: "flag-1",
      archiveFlag: async () => { apiCalls += 1; },
      FeatureApiError: TestFeatureApiError,
      revalidate: () => { throw new Error("cache refresh failed"); },
    });
    assert.deepEqual(archiveResult, {
      status: "success",
      message: "Feature flag archived.",
      resourceId: "flag-1",
    });
    assert.equal(apiCalls, 2);
    assert.equal(logged.length, 2);
  } finally {
    console.error = originalConsoleError;
  }
});

test("archive redirect keeps the selected project and a dashboard success notice", () => {
  assert.equal(
    getFlagArchiveRedirectUrl("project id/alpha"),
    "/dashboard?projectId=project%20id%2Falpha&notice=flag-archived",
  );
});

test("description validation rejects control characters while allowing multiline text", () => {
  assert.equal(parseFeatureFlagUpdateInput({ description: "contains\u0000null" }).success, false);
  assert.equal(parseFeatureFlagUpdateInput({ description: "first line\nsecond line\tindented" }).success, true);
});
