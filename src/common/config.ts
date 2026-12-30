/** Fails at startup, with a clear message, instead of on the first request. */
export function validateEnv(env: Record<string, unknown>) {
  const problems: string[] = [];
  if (!env.DATABASE_URL) problems.push('DATABASE_URL is missing');
  for (const name of ['JWT_SECRET', 'WEBHOOK_SECRET']) {
    const value = env[name];
    if (typeof value !== 'string' || value.length < 32) {
      problems.push(`${name} must be at least 32 characters`);
    }
  }
  if (problems.length) throw new Error(`Bad configuration: ${problems.join('; ')}`);
  return env;
}
