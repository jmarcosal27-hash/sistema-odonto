import { redirect } from "next/navigation";

/** A clínica começa pela Agenda: "/" só encaminha para lá, mantendo a query string (ex.: retorno de login). */
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) qs.append(k, x);
  redirect(`/agenda${qs.size ? `?${qs}` : ""}`);
}
