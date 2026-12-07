export async function api<T>(action: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${action}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    ...(body !== undefined && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) throw new Error(`${action} failed: ${response.status}`);
  return response.json() as Promise<T>;
}
