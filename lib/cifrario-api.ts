import type { NextRequest } from "next/server";

export async function proxyCifrarioApi(request: NextRequest): Promise<Response> {
  const endpoint = process.env.CIFRARIO_API_URL;
  if (!endpoint) {
    return Response.json(
      { error: "A API do Cifrário ainda não foi configurada." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const incomingUrl = new URL(request.url);
  const target = new URL(incomingUrl.pathname + incomingUrl.search, endpoint);
  const headers = new Headers();
  // Only forward headers the Worker uses. The browser IP and user-agent do not
  // belong on a server-to-server request and can cause Cloudflare to reject it.
  for (const key of ["accept", "content-type", "cookie"]) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }
  headers.set("origin", incomingUrl.origin);

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
      cache: "no-store",
      redirect: "manual",
    });
  } catch (error) {
    console.error("Cifrário API upstream request failed", {
      path: target.pathname,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return Response.json(
      { error: "Não foi possível conectar ao serviço do Cifrário. Tente novamente." },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const contentType = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok && contentType.toLowerCase().includes("text/html")) {
    console.error("Cifrário API returned an HTML error response", {
      path: target.pathname,
      status: upstream.status,
      requestId: upstream.headers.get("cf-ray") ?? upstream.headers.get("x-nf-request-id") ?? undefined,
    });
    return Response.json(
      { error: "O serviço do Cifrário retornou um erro temporário. Tente novamente." },
      { status: upstream.status, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.set("Cache-Control", "private, no-store");
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
}
