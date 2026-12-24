import { TriangleAlert } from "lucide-react";
import { Card } from "./ui";

// Guia rápido escrito para o SmillicOS. Conteúdo clínico: a dentista responsável deve revisar antes do uso.
const ITENS: { titulo: string; texto: string }[] = [
  { titulo: "Pálpebra caída", texto: "Pode aparecer alguns dias depois da aplicação perto dos olhos. Registre, avalie o paciente e siga o seu protocolo; costuma ser temporária." },
  { titulo: "Visão dupla", texto: "Peça avaliação logo. Se vier com outros sintomas de fraqueza, trate como emergência." },
  { titulo: "Sobrancelha caída ou testa pesada", texto: "Reavalie a região e as doses aplicadas e anote no prontuário. Combine o retorno com o paciente." },
  { titulo: "Assimetria", texto: "Espere o efeito se completar (cerca de 15 dias) antes de decidir qualquer ajuste. Registre com foto." },
  { titulo: "Hematoma", texto: "Compressa fria e orientação de não massagear a área. Registre e acompanhe." },
  { titulo: "Dor de cabeça", texto: "Costuma ser leve e passar sozinha. Se for forte ou durar, o paciente deve procurar o profissional." },
];

export function HofIntercorrencias() {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div role="alert" className="space-y-2 rounded-lg border-2 border-danger bg-danger-soft p-4 text-danger">
        <p className="flex items-center gap-2 font-bold"><TriangleAlert aria-hidden className="size-5" />Emergência: sinais de botulismo</p>
        <p>Dificuldade para engolir, falar ou respirar, visão embaçada ou fraqueza fora da área aplicada.</p>
        <p className="font-semibold">Encaminhe imediatamente ao pronto-socorro e notifique a vigilância sanitária (VigiMed, da Anvisa).</p>
      </div>
      <Card>
        <ul className="divide-y divide-border">{ITENS.map((i) => (
          <li key={i.titulo}><details className="group py-2"><summary className="min-h-11 cursor-pointer list-none py-2 font-semibold">{i.titulo}</summary><p className="pb-2 text-[15px] leading-6">{i.texto}</p></details></li>
        ))}</ul>
      </Card>
      <p className="text-center text-xs text-ink-muted">Guia de apoio. Texto a ser revisado pela dentista responsável antes do uso. Não substitui o julgamento clínico.</p>
    </div>
  );
}
