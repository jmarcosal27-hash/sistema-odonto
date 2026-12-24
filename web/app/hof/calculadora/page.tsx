import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { HofCalculator } from "@/components/hof-calculator";

// Com a chave TOXIN_TOOLS desligada a rota não existe (404).
export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <HofCalculator />;
}
