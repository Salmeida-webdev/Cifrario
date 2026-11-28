import { env } from "cloudflare:workers";
import { appLoginPassword, clearAppSessionCookie, createAppSessionCookie, hasAppSession } from "../../app/app-session";

const headers = { "Cache-Control": "private, no-store" };
const response = (body: Record<string, unknown>, status = 200, extraHeaders: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...headers, ...extraHeaders } });

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const expected = env.CIFRARIO_FRONTEND_URL;
  if (!origin || !expected) return false;
  try { return new URL(origin).origin === new URL(expected).origin; } catch { return false; }
}

const failedLogins = new Map<string, { count: number; resetAt: number }>();
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;

function loginLimit(request: Request): { blocked: boolean; key: string } {
  const key = (request.headers.get("cf-connecting-ip") ?? "unknown").slice(0, 80);
  const now = Date.now();
  const entry = failedLogins.get(key);
  if (!entry || entry.resetAt <= now) {
    failedLogins.set(key, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
    return { blocked: false, key };
  }
  return { blocked: entry.count >= MAX_LOGIN_ATTEMPTS, key };
}

function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index++) difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return difference === 0;
}

export async function GET(request: Request) {
  const authenticated = await hasAppSession("demo", request.headers.get("cookie"));
  return response({ authenticated });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return response({ message: "Origem inválida." }, 403);
  const limit = loginLimit(request);
  if (limit.blocked) return response({ message: "Muitas tentativas. Aguarde alguns minutos e tente novamente." }, 429, { "Retry-After": "600" });

  const expected = appLoginPassword();
  if (!expected) return response({ message: "O login interno ainda não foi configurado." }, 503);

  let body: unknown;
  try { body = await request.json(); } catch { return response({ message: "Não foi possível validar a solicitação." }, 400); }
  const password = typeof body === "object" && body !== null && "password" in body && typeof body.password === "string" ? body.password : "";
  if (password.length > 256 || !constantTimeEqual(password, expected)) {
    const entry = failedLogins.get(limit.key);
    if (entry) entry.count += 1;
    return response({ message: "Senha incorreta. Confira e tente novamente." }, 401);
  }

  try {
    failedLogins.delete(limit.key);
    return response({ authenticated: true }, 200, { "Set-Cookie": await createAppSessionCookie("demo") });
  } catch {
    return response({ message: "Não foi possível iniciar a sessão interna." }, 503);
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return response({ message: "Origem inválida." }, 403);
  return response({ authenticated: false }, 200, { "Set-Cookie": clearAppSessionCookie() });
}
