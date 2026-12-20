import { NextResponse } from "next/server";
import { handleMcp } from "@/lib/mcp/protocol";
import { supabaseMcpStore } from "@/lib/mcp/supabase-store";

// Servidor MCP remoto (Streamable HTTP, somente POST). Autenticação por token Bearer da clínica; sem cookie de sessão.
// Ver docs/MCP.md. Esta rota está liberada no middleware (PUBLIC) porque o token substitui o login.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: Request) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32003, message: "MCP indisponível: servidor sem Supabase configurado." } }, { status: 503 });
  }
  const body = req.method === "POST" ? await req.text() : "";
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 64);
  let r;
  try {
    r = await handleMcp({ method: req.method, authorization: req.headers.get("authorization"), body, ip }, { store: supabaseMcpStore() });
  } catch (e) {
    console.error("mcp:", e instanceof Error ? e.message : e); // sem dados do paciente no log
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Erro interno." } }, { status: 500, headers: { "cache-control": "no-store" } });
  }
  return r.body === null ? new NextResponse(null, { status: r.status, headers: r.headers }) : NextResponse.json(r.body, { status: r.status, headers: r.headers });
}

export { handle as POST, handle as GET, handle as DELETE };
