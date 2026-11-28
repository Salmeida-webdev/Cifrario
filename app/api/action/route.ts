import type { NextRequest } from "next/server";
import { proxyCifrarioApi } from "../../../lib/cifrario-api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const POST = (request: NextRequest) => proxyCifrarioApi(request);
