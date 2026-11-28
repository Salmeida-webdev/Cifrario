import type { Context } from "@netlify/edge-functions";

function makeNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=+$/, "");
}

export default async function security(_request: Request, context: Context): Promise<Response> {
  const response = await context.next();
  const contentType = response.headers.get("content-type") ?? "";

  if (!contentType.toLowerCase().includes("text/html") || response.status === 304) {
    return response;
  }

  const nonce = makeNonce();
  const html = (await response.text()).replace(
    /<script\\b(?![^>]*\\bnonce\\s*=)/gi,
    (tag) => `${tag} nonce="${nonce}"`,
  );

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.delete("etag");
  headers.delete("content-md5");
  headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' data: https:",
      "connect-src 'self' https://cifrario-api.syntra-b2b.workers.dev",
      "frame-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
      "upgrade-insecure-requests",
    ].join("; "),
  );

  return new Response(html, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
