export function resolveAuthCliEnvironment(source = process.env) {
  const directDatabaseUrl =
    source.AUTH_DATABASE_URL_DIRECT || source.AUTH_DATABASE_URL;

  if (!directDatabaseUrl) {
    throw new Error("AUTH_DATABASE_URL_DIRECT or AUTH_DATABASE_URL must be set");
  }

  return {
    ...source,
    // The Better Auth CLI loads the same config module as the application.
    // Override its runtime URL so DDL/check operations use a direct connection.
    AUTH_DATABASE_URL: directDatabaseUrl,
  };
}
