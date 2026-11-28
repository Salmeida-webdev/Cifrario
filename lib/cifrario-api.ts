import type { NextRequest } from "next/server";

export async function proxyCifrarioApi(request: NextRequest): Promise<Response> {
  const endpoint = process.env.CIFRARIO_API_URL;
  if (!endpoint) return Response.json({ error: "A API do Cifrário ainda não foi configurada." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  const incomingUrl = new URL(request.url);
  const target = new URL(incomingUrl.pathname + incomingUrl.search, endpoint);
  const headers = new Headers();
  for (const key of ["accept", "content-type", "cookie", "origin", "user-agent", "x-forwarded-for"]) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }
  headers.set("origin", incomingUrl.origin);
  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
    cache: "no-store",
    redirect: "manual",
  });
  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.set("Cache-Control", "private, no-store");
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
}
