export function assertSafeTestEnvironment(
  env: NodeJS.ProcessEnv = process.env,
): void {
  const testDbUrl = env.TEST_DATABASE_URL;
  const activeDbUrl = env.DATABASE_URL;

  if (!testDbUrl || !activeDbUrl || activeDbUrl !== testDbUrl) {
    throw new Error(
      'Refusing to run PostgreSQL integration tests: TEST_DATABASE_URL and DATABASE_URL must both be set and identical.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(testDbUrl);
  } catch {
    throw new Error(
      'Refusing to run PostgreSQL integration tests: invalid TEST_DATABASE_URL.',
    );
  }

  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error(
      `Refusing to run PostgreSQL integration tests on non-local host "${parsed.hostname}".`,
    );
  }

  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (!/(^|[_-])(test|scratch)([_-]|$)/i.test(dbName)) {
    throw new Error(
      `Refusing to run PostgreSQL integration tests on non-test database "${dbName}".`,
    );
  }

  if (env.REAL_MONEY_OPERATIONS_ENABLED !== 'false') {
    throw new Error(
      'REAL_MONEY_OPERATIONS_ENABLED must be explicitly "false".',
    );
  }
}
