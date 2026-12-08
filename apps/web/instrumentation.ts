export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getEnv } = await import('@/lib/env');
    // Fail loudly at server startup if hosted mode configuration is incomplete
    getEnv();
    const { recoverOrphanedRuns } = await import('@/lib/queue');
    recoverOrphanedRuns();
  }
}
