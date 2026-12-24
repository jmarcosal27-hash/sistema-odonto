import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { HofAnamnese } from "@/components/hof-anamnese";

export const metadata: Metadata = { title: "Anamnese HOF" };

export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <HofAnamnese />;
}
