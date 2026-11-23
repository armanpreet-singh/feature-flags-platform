export interface AnalyticsFilterInput {
  readonly from?: string | readonly string[] | undefined;
  readonly to?: string | readonly string[] | undefined;
  readonly flagKey?: string | readonly string[] | undefined;
}

export interface AnalyticsFilterValues {
  readonly from: string;
  readonly to: string;
  readonly flagKey?: string;
}

export type AnalyticsFilterResult =
  | {
      readonly success: true;
      readonly filters: AnalyticsFilterValues;
    }
  | {
      readonly success: false;
      readonly message: string;
    };

export function resolveAnalyticsFilters(
  input: AnalyticsFilterInput,
  now?: Date,
): AnalyticsFilterResult;
