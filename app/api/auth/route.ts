import type { NextRequest } from "next/server";
import { proxyCifrarioApi } from "../../../lib/cifrario-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const GET = (request: NextRequest) => proxyCifrarioApi(request);
export const POST = (request: NextRequest) => proxyCifrarioApi(request);
export const DELETE = (request: NextRequest) => proxyCifrarioApi(request);
