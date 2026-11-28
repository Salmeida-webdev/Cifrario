import { env } from "cloudflare:workers";

const COOKIE_NAME = "cifrario_app_session";
const SESSION_SECONDS = 60 * 60 * 8;
const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function signingKey() {
  const secret = env.CIFRARIO_SESSION_SECRET;
  if (!secret) throw new Error("Sessões internas não configuradas.");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function cookieValue(cookieHeader: string | null): string | null {
  const cookie = cookieHeader?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return cookie ? cookie.slice(COOKIE_NAME.length + 1) : null;
}

export async function createAppSessionCookie(userId: string): Promise<string> {
  const payload = encoder.encode(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(), payload));
  return `${COOKIE_NAME}=${toBase64Url(payload)}.${toBase64Url(signature)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_SECONDS}`;
}

export async function hasAppSession(userId: string, cookieHeader: string | null): Promise<boolean> {
  try {
    const value = cookieValue(cookieHeader);
    if (!value) return false;
    const [encodedPayload, encodedSignature, extra] = value.split(".");
    if (!encodedPayload || !encodedSignature || extra) return false;
    const payload = fromBase64Url(encodedPayload);
    const signature = fromBase64Url(encodedSignature);
    const valid = await crypto.subtle.verify("HMAC", await signingKey(), signature, payload);
    if (!valid) return false;
    const session = JSON.parse(new TextDecoder().decode(payload));
    return session.sub === userId && Number.isSafeInteger(session.exp) && session.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function clearAppSessionCookie(): string {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function appLoginPassword(): string | undefined {
  return env.CIFRARIO_LOGIN_PASSWORD;
}
