import "dotenv/config";
import { NestFactory } from "@nestjs/core";

import { AppModule } from "../dist/app.module.js";
import { AnalyticsAggregationService } from "../dist/analytics/analytics-aggregation.service.js";

function parseUtcDay(value) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/u.test(value)) {
    throw new Error("Dates must use YYYY-MM-DD format.");
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error("Date is not a valid UTC calendar day.");
  }
  return parsed;
}

async function main() {
  const [startValue, endValue, ...extra] = process.argv.slice(2);
  if (!startValue || !endValue || extra.length > 0) {
    throw new Error(
      "Usage: pnpm --filter @feature-flags/api analytics:aggregate -- <start-utc-day> <end-utc-day-exclusive>",
    );
  }

  const start = parseUtcDay(startValue);
  const end = parseUtcDay(endValue);
  const application = await NestFactory.createApplicationContext(AppModule, {
    logger: ["error"],
  });
  try {
    const result = await application
      .get(AnalyticsAggregationService)
      .rebuildDailyRollups(start, end);
    process.stdout.write(`${JSON.stringify(result)}\\n`);
  } finally {
    await application.close();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : "Analytics aggregation failed.";
  process.stderr.write(`Analytics aggregation failed: ${message}\\n`);
  process.exitCode = 1;
});
