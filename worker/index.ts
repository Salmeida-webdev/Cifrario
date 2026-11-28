import * as auth from "./api/auth";
import * as demo from "./api/demo";
import * as action from "./api/action";

const routes: Record<string, Record<string, (request: Request) => Promise<Response>>> = {
  "/api/auth": { GET: auth.GET, POST: auth.POST, DELETE: auth.DELETE },
  "/api/demo": { GET: demo.GET },
  "/api/action": { POST: action.POST },
};

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/healthz") return Response.json({ ok: true, service: "cifrario-api" }, { headers: { "Cache-Control": "no-store" } });
    const method = routes[url.pathname]?.[request.method];
    if (!method) return Response.json({ error: "Rota não encontrada." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    try { return await method(request); }
    catch (error) {
      console.error("Cifrário API error", error);
      return Response.json({ error: "Não foi possível concluir a solicitação." }, { status: 500, headers: { "Cache-Control": "no-store" } });
    }
  },
};
