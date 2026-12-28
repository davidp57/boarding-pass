/** Le serveur répond : `/api/` ne passe jamais par le cache du service worker. */
export async function serverReachable(timeoutMs = 5000): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(timeoutMs)
    return (await fetch('/api/health', { cache: 'no-store', signal })).ok
  } catch {
    return false
  }
}
