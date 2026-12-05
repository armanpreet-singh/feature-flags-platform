import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  FeatureFlagsProvider,
  useFeatureFlag,
  useFeatureFlags,
} from "../dist/index.js";

function createFakeEvaluator() {
  const state = {
    evaluations: 0,
    subscriptions: 0,
    closed: 0,
  };
  const evaluate = async () => {
    state.evaluations += 1;
    return true;
  };
  const subscribeToRefresh = (onRefresh) => {
    state.subscriptions += 1;
    return {
      close() {
        state.closed += 1;
      },
      emit: onRefresh,
    };
  };
  return { state, evaluate, subscribeToRefresh };
}

test("React provider renders the caller default during SSR without evaluating or subscribing", () => {
  const fake = createFakeEvaluator();
  // biome-ignore lint/correctness/noComponentHookFactories: This probe is scoped to one isolated server-rendering test.
  function FlagProbe() {
    const state = useFeatureFlag("checkout-v2", { attributes: { plan: "free" } }, false);
    return createElement(
      "output",
      {
        "data-value": String(state.value),
        "data-loading": String(state.isLoading),
        "data-error": String(state.error !== null),
        "data-refresh": String(typeof state.refresh === "function"),
      },
      String(state.value),
    );
  }

  const html = renderToStaticMarkup(
    createElement(
      FeatureFlagsProvider,
      {
        evaluate: fake.evaluate,
        subscribeToRefresh: fake.subscribeToRefresh,
      },
      createElement(FlagProbe),
    ),
  );

  assert.match(html, /data-value="false"/u);
  assert.match(html, /data-loading="true"/u);
  assert.match(html, /data-error="false"/u);
  assert.match(html, /data-refresh="true"/u);
  assert.equal(fake.state.evaluations, 0, "server rendering never invokes the evaluator");
  assert.equal(fake.state.subscriptions, 0, "server rendering never opens a refresh channel");
  assert.equal(fake.state.closed, 0);
});

test("useFeatureFlag preserves a true caller default during SSR", () => {
  const fake = createFakeEvaluator();
  // biome-ignore lint/correctness/noComponentHookFactories: This probe is scoped to one isolated server-rendering test.
  function FlagProbe() {
    const state = useFeatureFlag("beta-checkout", { attributes: { plan: "pro" } }, true);
    return createElement("output", { "data-value": String(state.value) }, "ready");
  }

  const html = renderToStaticMarkup(
    createElement(
      FeatureFlagsProvider,
      { evaluate: fake.evaluate },
      createElement(FlagProbe),
    ),
  );

  assert.match(html, /data-value="true"/u);
  assert.equal(fake.state.evaluations, 0);
});

test("useFeatureFlags exposes manual refresh only inside the provider", () => {
  const fake = createFakeEvaluator();
  // biome-ignore lint/correctness/noComponentHookFactories: This probe is scoped to one isolated server-rendering test.
  function RefreshProbe() {
    const { refresh } = useFeatureFlags();
    return createElement("output", { "data-refresh": String(typeof refresh) }, "refresh");
  }

  const html = renderToStaticMarkup(
    createElement(
      FeatureFlagsProvider,
      { evaluate: fake.evaluate },
      createElement(RefreshProbe),
    ),
  );
  assert.match(html, /data-refresh="function"/u);
  assert.throws(
    () => renderToStaticMarkup(createElement(RefreshProbe)),
    /must be rendered inside FeatureFlagsProvider/u,
  );
});

test("hooks fail clearly when rendered without FeatureFlagsProvider", () => {
  // biome-ignore lint/correctness/noComponentHookFactories: This probe is scoped to one isolated server-rendering test.
  function FlagProbe() {
    return createElement(
      "output",
      null,
      String(useFeatureFlag("checkout-v2", { attributes: { plan: "free" } }, false).value),
    );
  }

  assert.throws(
    () => renderToStaticMarkup(createElement(FlagProbe)),
    /must be rendered inside FeatureFlagsProvider/u,
  );
});
