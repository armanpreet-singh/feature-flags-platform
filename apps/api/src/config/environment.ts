import { z } from "zod";

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
});

export interface ApiEnvironment {
  port: number;
}

export function loadEnvironment(
  source: Record<string, string | undefined> = process.env,
): ApiEnvironment {
  const result = environmentSchema.safeParse(source);

  if (!result.success) {
    const invalidFields = [
      ...new Set(result.error.issues.flatMap((issue) => issue.path.map(String))),
    ];
    throw new Error(
      `Invalid API environment configuration: ${invalidFields.join(", ")}.`,
    );
  }

  return { port: result.data.PORT };
}
