import type { AnamnesisQuestion } from "../types.ts";

type Q = Omit<AnamnesisQuestion, "id">;
const t = (section: Q["section"], text: string): Q => ({ text, kind: "text", section });
const y = (section: Q["section"], text: string, extra: Partial<Q> = {}): Q => ({ text, kind: "yesno", section, ...extra });

/** Anamnese de harmonização orofacial. Texto próprio; a dentista responsável revisa antes do uso. */
export const ANAMNESE_HOF: { name: string; questions: Q[] } = {
  name: "Anamnese HOF",
  questions: [
    t("identificacao", "Nome completo"),
    t("identificacao", "Data de nascimento"),
    t("identificacao", "Telefone para contato"),
    t("identificacao", "Profissão"),

    t("motivo", "O que mais incomoda você no rosto hoje?"),
    t("motivo", "Que regiões quer tratar? (glabela, testa, pés de galinha, outras)"),
    t("motivo", "Algo mais incomoda? (suor excessivo, bruxismo, sorriso gengival, pescoço, manchas, olheiras, lábios, flacidez)"),
    y("motivo", "Já aplicou toxina botulínica?", { help: "Se sim, escreva quando foi e qual marca." }),
    y("motivo", "Já teve alguma intercorrência ou não gostou do resultado de uma aplicação?", { alert: true }),
    t("motivo", "O que espera do resultado?"),
    y("motivo", "Tem algum evento importante nos próximos 15 dias?"),

    y("alergias_medicamentos", "Tem alergia a algum medicamento ou a componente da toxina (como albumina)?", { alert: true, summaryKey: "alergia" }),
    y("alergias_medicamentos", "Usa anticoagulante, aspirina ou anti-inflamatório?", { alert: true, summaryKey: "anticoagulante" }),
    y("alergias_medicamentos", "Usa antibiótico aminoglicosídeo ou relaxante muscular?", { alert: true }),
    y("alergias_medicamentos", "Usa outros medicamentos ou suplementos? Se sim, quais?", { summaryKey: "medicamentos" }),

    y("saude_geral", "Tem miastenia gravis, síndrome de Lambert-Eaton, ELA ou outra doença neuromuscular?", { alert: true }),
    y("saude_geral", "Tem infecção ou inflamação na região a tratar?", { alert: true }),
    y("saude_geral", "Tem distúrbio de coagulação?", { alert: true }),
    y("saude_geral", "Já teve paralisia facial (como paralisia de Bell)?", { alert: true }),
    y("saude_geral", "Tem pálpebra caída ou assimetria no rosto?", { alert: true }),
    y("saude_geral", "Tem dificuldade para engolir ou respirar?", { alert: true }),
    y("saude_geral", "Fez preenchimento, laser ou outro procedimento recente na região?"),
    y("saude_geral", "Tem outras doenças? Se sim, quais?"),
    y("saude_geral", "Está grávida, amamentando ou planeja engravidar em breve?", { alert: true, summaryKey: "gestacao", help: "Se não se aplica a você, marque \"Não se aplica\"." }),

    y("habitos", "Fuma?"),
    y("habitos", "Toma sol com frequência?"),
    y("habitos", "Faz atividade física intensa?"),

    y("habitos", "Autoriza fotos para o prontuário e o acompanhamento do tratamento?"),
    y("habitos", "Autoriza o uso das fotos para divulgação, sem o seu nome?"),
  ],
};
