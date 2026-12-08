import "server-only";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

// Leaves room under Vercel's 4.5 MB limit.
export const MAX_IMAGE = 4_000_000;

const privateNetworks = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) privateNetworks.addSubnet(net, bits);

/** Only public websites, so a pasted link can't reach anything inside the server's network. */
async function checkPublic(url: URL) {
  if (url.protocol !== "https:" || url.port || url.username || isIP(url.hostname) || url.hostname.startsWith("[")) {
    throw new Error("Not a public https link");
  }
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some((a) => privateNetworks.check(a.address))) throw new Error("Not a public address");
}

/** The image a link opens, or an error when it isn't one. */
export async function fetchImage(link: string): Promise<{ type: string; data: Uint8Array<ArrayBuffer> }> {
  const signal = AbortSignal.timeout(10_000);
  let url = new URL(link);
  for (let hop = 0; hop < 5; hop++) {
    await checkPublic(url);
    const response = await fetch(url, {
      redirect: "manual",
      signal,
      headers: { Accept: "image/*", "User-Agent": "Mozilla/5.0 (compatible; ImageFetcher/1.0)" },
    });
    const next = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && next) {
      await response.body?.cancel();
      url = new URL(next, url);
      continue;
    }
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
    if (!response.ok || !response.body || !/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) {
      await response.body?.cancel();
      throw new Error("Not an image");
    }
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > MAX_IMAGE) throw new Error("Image is too big");
      parts.push(part);
    }
    return { type, data: new Uint8Array(Buffer.concat(parts)) };
  }
  throw new Error("Too many redirects");
}
