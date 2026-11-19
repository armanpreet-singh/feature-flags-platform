/**
 * Compile-only verification for the shared strict TypeScript baseline.
 *
 * This file intentionally contains no application runtime behavior. Expected
 * diagnostics below ensure strict null checking, unchecked-index checking and
 * implicit-any checking remain enabled.
 */

type FlagAttributeValue = boolean | number | string;
type FlagAttributes = Readonly<Record<string, FlagAttributeValue>>;

function readAttribute(
  attributes: FlagAttributes,
  key: string,
): FlagAttributeValue | undefined {
  return attributes[key];
}

const emptyAttributes: FlagAttributes = {};
void readAttribute(emptyAttributes, "plan");

// strictNullChecks must reject assigning undefined to a required string.
// @ts-expect-error strict null checking is required by the shared baseline.
const invalidString: string = undefined;
void invalidString;

// noUncheckedIndexedAccess must account for absent dynamic record keys.
// @ts-expect-error a record lookup may not contain the requested key.
const invalidAttribute: FlagAttributeValue = emptyAttributes["missing"];
void invalidAttribute;

// strict mode must reject an untyped function parameter.
// @ts-expect-error implicit any parameters are not permitted.
function implicitAny(value) {
  return value;
}
void implicitAny;
