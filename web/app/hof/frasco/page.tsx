import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { HofFrasco } from "@/components/hof-frasco";

export const metadata: Metadata = { title: "Frasco aberto" };

export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <HofFrasco />;
}
