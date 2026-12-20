import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { generateToken } from "@/lib/mcp/tokens";
import { SCOPES } from "@/lib/mcp/scopes";

// Gestão dos tokens MCP pelo DONO da clínica (sessão normal). As políticas RLS de mcp_tokens reforçam "só o dono".
export const dynamic = "force-dynamic";

const create = z.object({
  name: z.string().trim().min(1).max(60),
  scopes: z.array(z.enum(SCOPES)).min(1).max(SCOPES.length),
  expiresInDays: z.number().int().min(1).max(365).default(90),
}).strict();

async function owner() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Entre na sua conta." }, { status: 401 }) } as const;
  // Clínica = a MESMA que o app usa (vínculo ativo mais antigo, desempate por clinic_id); o vínculo precisa ser de dono.
  const { data: m, error } = await sb.from("clinic_members").select("clinic_id,role").eq("user_id", user.id).eq("status", "active").order("created_at", { ascending: true }).order("clinic_id", { ascending: true }).limit(1).maybeSingle();
  if (error) return { error: NextResponse.json({ error: "Não foi possível verificar o seu acesso." }, { status: 500 }) } as const;
  if (!m || m.role !== "owner") return { error: NextResponse.json({ error: "Só o dono da clínica gerencia o acesso MCP." }, { status: 403 }) } as const;
  return { sb, clinicId: m.clinic_id as string };
}

export async function GET() {
  const o = await owner(); if ("error" in o) return o.error;
  const [tokens, audit] = await Promise.all([
    o.sb.from("mcp_tokens").select("id,name,token_prefix,scopes,expires_at,revoked_at,last_used_at,created_at").eq("clinic_id", o.clinicId).order("created_at", { ascending: false }).limit(50),
    o.sb.from("mcp_audit_log").select("id,token_id,method,tool,status,created_at").eq("clinic_id", o.clinicId).order("created_at", { ascending: false }).limit(15),
  ]);
  if (tokens.error || audit.error) return NextResponse.json({ error: "Falha ao carregar." }, { status: 500 });
  return NextResponse.json({ tokens: tokens.data, audit: audit.data });
}

export async function POST(req: Request) {
  const o = await owner(); if ("error" in o) return o.error;
  const p = create.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Informe um nome, ao menos um escopo e a validade (1 a 365 dias)." }, { status: 400 });
  const { token, hash, display } = generateToken();
  const expires = new Date(Date.now() + p.data.expiresInDays * 86400_000).toISOString();
  const { data, error } = await o.sb.from("mcp_tokens").insert({ clinic_id: o.clinicId, name: p.data.name, token_hash: hash, token_prefix: display, scopes: p.data.scopes, expires_at: expires }).select("id").single();
  if (error) return NextResponse.json({ error: "Não foi possível criar o token (a clínica precisa estar com o acesso em vigor)." }, { status: 400 });
  // O token em texto aparece SÓ nesta resposta; não é guardado em lugar nenhum.
  return NextResponse.json({ id: data.id, token, expiresAt: expires }, { headers: { "cache-control": "no-store" } });
}

export async function DELETE(req: Request) {
  const o = await owner(); if ("error" in o) return o.error;
  const id = z.string().uuid().safeParse(new URL(req.url).searchParams.get("id"));
  if (!id.success) return NextResponse.json({ error: "Token inválido." }, { status: 400 });
  const { data, error } = await o.sb.from("mcp_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id.data).eq("clinic_id", o.clinicId).is("revoked_at", null).select("id");
  if (error) return NextResponse.json({ error: "Falha ao revogar." }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Token não encontrado ou já revogado." }, { status: 404 });
  return NextResponse.json({ revoked: true });
}
