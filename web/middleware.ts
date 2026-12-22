import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { canAccessStrict, homeFor, isGuarded, type Role } from "@/lib/roles";

const PUBLIC = ["/entrar", "/auth", "/agendar", "/painel-tv", "/api/stripe/webhook", "/api/mcp", "/privacidade", "/termos"]; // /api/mcp usa token Bearer próprio (só essa rota exata; /api/mcp-tokens exige login)

export async function middleware(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    // Em produção, faltar a configuração nunca pode virar "modo demonstração" sem login.
    if (process.env.NODE_ENV === "production") return new NextResponse("Configuração do servidor incompleta.", { status: 503 });
    return NextResponse.next(); // modo demonstração (desenvolvimento)
  }

  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;
  if (!user && !PUBLIC.some((p) => path === p || path.startsWith(p + "/"))) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
    const to = req.nextUrl.clone();
    to.pathname = "/entrar";
    to.search = "";
    return NextResponse.redirect(to);
  }
  // Papel x rota: só consulta o banco nas rotas protegidas. A RLS segue sendo a barreira dos dados; isto evita abrir a tela.
  if (user && isGuarded(path)) {
    // Mesma ordem de lib/remote.ts e app/api/mcp-tokens (vínculo mais antigo, depois clinic_id).
    const { data, error } = await supabase.from("clinic_members").select("role").eq("user_id", user.id).eq("status", "active").order("created_at", { ascending: true }).order("clinic_id", { ascending: true }).limit(1);
    const role = error ? undefined : (data?.[0]?.role as Role | undefined);
    // Nuvem: erro na consulta ou ausência de vínculo ativo nega a rota protegida (a demonstração nem chega aqui).
    if (!canAccessStrict(role, path)) {
      const to = req.nextUrl.clone();
      to.pathname = homeFor(role); // sem papel: /agenda (não protegida), sem laço de redirecionamento
      to.search = "";
      return NextResponse.redirect(to);
    }
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|brand/).*)"],
};
