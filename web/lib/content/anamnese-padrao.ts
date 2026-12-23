import type { AnamnesisQuestion } from "../types.ts";

type Q = Omit<AnamnesisQuestion, "id">;

const t = (section: Q["section"], text: string, extra: Partial<Q> = {}): Q => ({ text, kind: "text", section, ...extra });
const y = (section: Q["section"], text: string, extra: Partial<Q> = {}): Q => ({ text, kind: "yesno", section, ...extra });

const CIRURGIA: Q["contexts"] = ["geral", "cirurgia"];

/**
 * Modelo padrão de anamnese (v2). Texto próprio, em linguagem simples.
 * Perguntas "core" mantêm o texto adaptável, mas não saem da ficha.
 * Revisão clínica pelo dentista responsável é necessária antes do uso (ver reviewedBy no template).
 */
export const ANAMNESE_PADRAO_V2: { name: string; version: string; questions: Q[] } = {
  name: "Anamnese padrão",
  version: "2.0",
  questions: [
    // Identificação
    t("identificacao", "Nome completo"),
    t("identificacao", "Data de nascimento"),
    t("identificacao", "Número de um documento (CPF ou RG)"),
    t("identificacao", "Telefone para contato"),
    t("identificacao", "Endereço"),

    // Motivo da consulta
    t("motivo", "O que trouxe você à consulta? Quando isso começou?"),
    t("motivo", "Como isso mudou desde o começo? O que você já fez a respeito?"),
    t("motivo", "Em que parte da boca ou do rosto você sente o incômodo?"),
    t("motivo", "De 0 a 10, qual a intensidade da dor hoje? (0 é sem dor)"),
    t("motivo", "Quando foi sua última consulta com dentista?"),
    t("motivo", "Como é a sua rotina de higiene? Escovação, fio dental e enxaguante."),

    // Alergias e medicamentos
    y("alergias_medicamentos", "Tem alergia a algum medicamento, como antibiótico ou anti-inflamatório?", { alert: true, core: true, summaryKey: "alergia" }),
    y("alergias_medicamentos", "Já teve reação ruim a anestesia local, como a do dentista?", { alert: true, core: true }),
    y("alergias_medicamentos", "Tem alergia a látex, metal ou outro material?", { alert: true }),
    y("alergias_medicamentos", "Usa algum medicamento, suplemento ou chá medicinal? Se sim, escreva os nomes.", { core: true, summaryKey: "medicamentos" }),
    y("alergias_medicamentos", "Usa remédio para afinar o sangue (anticoagulante)?", { alert: true, core: true, summaryKey: "anticoagulante", help: "Exemplos: varfarina, rivaroxabana, apixabana, clopidogrel." }),
    y("alergias_medicamentos", "Tem osteoporose ou usa remédio para proteger os ossos?", { alert: true, core: true, help: "Alguns remédios para os ossos são injetáveis ou tomados uma vez por semana ou por mês." }),
    y("alergias_medicamentos", "Está grávida ou amamentando?", { alert: true, core: true, summaryKey: "gestacao" }),

    // Coração e sangue
    y("coracao_sangue", "Tem pressão alta ou pressão baixa?", { summaryKey: "pressao" }),
    y("coracao_sangue", "Tem algum problema no coração, no ritmo dos batimentos ou usa marca-passo?", { alert: true, core: true, summaryKey: "cardiaco", help: "Ritmo dos batimentos também é chamado de arritmia." }),
    y("coracao_sangue", "Já teve infecção na válvula do coração (endocardite) ou usa válvula artificial?", { alert: true, contexts: CIRURGIA, help: "Endocardite é uma infecção na parte interna do coração." }),
    y("coracao_sangue", "Já teve infarto, derrame (AVC) ou colocou stent?", { alert: true }),
    y("coracao_sangue", "Tem problema de coagulação, sangra muito para estancar ou tem anemia?", { alert: true, core: true }),

    // Saúde geral
    y("saude_geral", "Está em tratamento médico, ou teve internação ou cirurgia nos últimos meses?"),
    y("saude_geral", "Tem diabetes?", { alert: true, core: true, summaryKey: "diabetes" }),
    y("saude_geral", "Tem algum problema na tireoide ou usa hormônio?"),
    y("saude_geral", "Tem ou já teve problema nos rins ou no fígado, como hepatite?"),
    y("saude_geral", "Tem asma, bronquite ou outro problema no pulmão?"),
    y("saude_geral", "Já teve convulsão, desmaios frequentes ou outro problema neurológico?"),
    y("saude_geral", "Tem doença autoimune, imunidade baixa ou fez transplante?", { alert: true, core: true, help: "Doença autoimune é quando o corpo ataca as próprias células, como lúpus." }),
    y("saude_geral", "Já tratou câncer, com quimioterapia ou imunoterapia?", { alert: true, core: true }),
    y("saude_geral", "Já fez radioterapia na cabeça ou no pescoço?", { alert: true, contexts: CIRURGIA }),
    y("saude_geral", "Tem alguma doença que pode passar para outras pessoas, como hepatite, HIV ou tuberculose?", { alert: true, core: true, help: "Esta informação é protegida por sigilo e ajuda a equipe a cuidar de todos." }),
    y("saude_geral", "Tem refluxo, azia ou vômitos frequentes?", { help: "O ácido do estômago pode desgastar o esmalte dos dentes." }),
    y("saude_geral", "Faz acompanhamento para ansiedade, depressão ou outra questão emocional?"),
    // HOF
    y("saude_geral", "Já teve reação a preenchedor ou toxina botulínica?", { alert: true, contexts: ["hof"] }),
    y("saude_geral", "Tem herpes labial que volta com frequência?", { contexts: ["hof"] }),
    y("saude_geral", "Sua cicatrização costuma deixar cicatriz alta ou queloide?", { contexts: ["hof"], help: "Queloide é uma cicatriz que cresce além do corte." }),
    y("saude_geral", "Tem doença autoimune ou doença que afeta os nervos e músculos?", { alert: true, contexts: ["hof"] }),
    y("saude_geral", "Usa aspirina, anticoagulante ou anti-inflamatório com frequência?", { alert: true, contexts: ["hof"], help: "Esses remédios podem causar manchas roxas depois do procedimento." }),

    // Saúde bucal
    y("saude_bucal", "A gengiva sangra, algum dente está mole ou o mau hálito não passa?"),
    y("saude_bucal", "Tem alguma ferida na boca que não sara há mais de 15 dias?"),
    y("saude_bucal", "Sente a boca seca ou os dentes sensíveis ao frio, ao quente ou ao doce?"),
    y("saude_bucal", "Sente dor ao mastigar, ou dor, estalo ou travamento ao abrir a boca?"),
    y("saude_bucal", "Range ou aperta os dentes de dia ou à noite?"),
    y("saude_bucal", "Usa aparelho, placa, prótese ou tem implante na boca?"),
    y("saude_bucal", "Já teve algum problema durante ou depois de um tratamento no dentista?"),
    // Orto
    y("saude_bucal", "Acorda com dor de cabeça ou dor no rosto, perto do ouvido?", { contexts: ["orto"] }),

    // Hábitos
    y("habitos", "Fuma ou usa cigarro eletrônico (vape)?"),
    y("habitos", "Toma bebida alcoólica com frequência?"),
    y("habitos", "Usa outras drogas?", { help: "Sua resposta é protegida por sigilo." }),
    y("habitos", "Tem ou teve o hábito de chupar dedo, roer unha ou morder objetos?", { contexts: ["orto"] }),
    y("habitos", "Respira pela boca ou ronca durante o sono?", { contexts: ["orto"] }),
    t("habitos", "Tem algo mais, seu ou de alguém da família, que a equipe deva saber sobre saúde?"),
  ],
};

export const ANAMNESE_DECLARACAO =
  "Declaro que informei o que sei sobre a minha saúde. Pude tirar minhas dúvidas e me comprometo a avisar a equipe se algo mudar. " +
  "Esta ficha não é um consentimento para procedimento nem uma autorização de uso de imagem.";

export const ANAMNESE_AVISO_DADOS =
  "As informações desta ficha são usadas apenas para o seu atendimento e ficam sob sigilo na clínica. " +
  "Você pode pedir acesso ou correção dos seus dados a qualquer momento, falando com a clínica. " +
  "Preencher esta ficha não autoriza a divulgação das suas informações.";

export const ANAMNESE_FONTES: string[] = [
  "Manual de prontuário odontológico do Conselho Federal de Odontologia (CFO).",
  "Boas práticas gerais de anamnese em odontologia.",
  "Texto escrito para o SmillicOS e sujeito à revisão clínica do dentista responsável.",
];
