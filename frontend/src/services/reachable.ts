/** Le serveur répond : `/api/` ne passe jamais par le cache du service worker. */
export async function serverReachable(): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(5000)
    return (await fetch('/api/health', { cache: 'no-store', signal })).ok
  } catch {
    return false
  }
}
