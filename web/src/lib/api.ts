/** The deployment that answered the last refresh. */
export let serverBuild: string | null = null;

export class ApiError extends Error {
  constructor(
    action: string,
    readonly status: number,
  ) {
    super(`${action} failed: ${status}`);
  }
}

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
  if (!response.ok) throw new ApiError(action, response.status);
  serverBuild = response.headers.get("X-Home-Hub-Build") ?? serverBuild;
  return response.json() as Promise<T>;
}
