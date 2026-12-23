import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { ToxinCalculator } from "@/components/toxin-calculator";

// Com a chave TOXIN_TOOLS desligada a rota não existe (404).
export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <ToxinCalculator />;
}
