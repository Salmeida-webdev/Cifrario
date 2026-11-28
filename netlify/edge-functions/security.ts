import type { Context } from "@netlify/edge-functions";

const API_ORIGIN = "https://cifrario-api.syntra-b2b.workers.dev";

function makeNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=+$/, "");
}

async function proxyApi(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  const target = new URL(`${incoming.pathname}${incoming.search}`, API_ORIGIN);
  const headers = new Headers();
  for (const name of ["accept", "content-type", "cookie"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("origin", incoming.origin);

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
      cache: "no-store",
      redirect: "manual",
    });

    // Buffer the Worker response before returning it. This avoids handing a
    // cross-runtime response stream from Cloudflare through Nitro's Node proxy.
    const body = await upstream.arrayBuffer();
    const responseHeaders = new Headers(upstream.headers);
    for (const name of ["content-length", "content-encoding", "transfer-encoding", "etag", "content-md5"]) {
      responseHeaders.delete(name);
    }
    responseHeaders.set("Cache-Control", "private, no-store");
    responseHeaders.set("X-Content-Type-Options", "nosniff");
    responseHeaders.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return new Response(body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error("Cifrário edge API proxy failed", {
      path: target.pathname,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return Response.json(
      { error: "Não foi possível conectar ao serviço do Cifrário. Tente novamente." },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

export default async function security(request: Request, context: Context): Promise<Response> {
  const incoming = new URL(request.url);
  if (incoming.pathname.startsWith("/api/")) return proxyApi(request);

  const response = await context.next();
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("text/html") || response.status === 304 || !response.ok) {
    return response;
  }

  const nonce = makeNonce();
  let html: string;
  try {
    html = await response.text();
  } catch (error) {
    console.error("Cifrário HTML response decoding failed", {
      status: response.status,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    const headers = new Headers(response.headers);
    for (const name of ["content-length", "content-encoding", "etag", "content-md5"]) headers.delete(name);
    headers.set("Cache-Control", "no-store");
    return new Response("Não foi possível processar a página. Tente novamente.", { status: 502, headers });
  }

  html = html.replace(/<script\b(?![^>]*\bnonce\s*=)/gi, (tag) => `${tag} nonce="${nonce}"`);
  const headers = new Headers(response.headers);
  for (const name of ["content-length", "content-encoding", "etag", "content-md5"]) headers.delete(name);
  headers.set("Content-Security-Policy", [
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
  ].join("; "));
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  return new Response(html, { status: response.status, statusText: response.statusText, headers });
}
