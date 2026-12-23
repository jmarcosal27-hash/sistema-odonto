// Modelos da casa de orientações pós-procedimento. Texto de apoio ao paciente, em linguagem simples.
// Regras: sem nome de medicamento, dose, intervalo ou duração de remédio; sem promessa de resultado.
// A prescrição é transcrita pelo profissional em cada documento. Todo texto deve ser revisado pelo dentista responsável.
import type { PostopBlock, PostopBlockKind, PostopPeriod, PostopTemplate } from "../types";

type Alvo = "tooth" | "arch" | "none";
type Linha = [PostopPeriod, PostopBlockKind, string];

const SUFIXO: Record<PostopPeriod, string> = {
  primeiras_24h: "24h",
  dias_2_3: "2a3",
  dias_4_7: "4a7",
  depois: "depois",
};

const APOIO =
  "Estas orientações são de apoio e não substituem a conversa com o dentista, que pode ajustá-las ao seu caso.";

/** Sinais de alerta comuns a todos os modelos. */
const PROCURAR_COMUNS: Linha[] = [
  ["primeiras_24h", "procurar", "Sangramento que não para mesmo seguindo a conduta indicada pelo dentista: entre em contato com o consultório."],
  ["dias_2_3", "procurar", "Febre: avise o consultório."],
  ["dias_2_3", "procurar", "Inchaço que continua aumentando em vez de diminuir: entre em contato com o consultório."],
  ["dias_4_7", "procurar", "Dor que piora em vez de melhorar com o passar dos dias: entre em contato com o consultório."],
  ["dias_4_7", "procurar", "Pus ou mau cheiro na região: entre em contato com o consultório."],
];

interface Spec {
  key: string;
  name: string;
  area: string;
  intro: string;
  linhas: Linha[];
}

const SPECS: Spec[] = [
  {
    key: "extracao_simples",
    name: "Extração de dente",
    area: "Cirurgia",
    intro: "Foi retirado um dente. No lugar forma-se um coágulo, que funciona como um curativo natural e precisa ficar ali para a gengiva cicatrizar.",
    linhas: [
      ["primeiras_24h", "fazer", "Morda a gaze com firmeza, sem ficar trocando de posição, pelo tempo que o dentista indicou."],
      ["primeiras_24h", "fazer", "Descanse e, ao deitar, mantenha a cabeça um pouco mais alta que o corpo."],
      ["primeiras_24h", "fazer", "Prefira alimentos frios ou mornos, líquidos ou pastosos, e mastigue do lado oposto."],
      ["primeiras_24h", "evitar", "Não cuspa com força, não use canudo e não mexa no local com a língua, o dedo ou objetos."],
      ["primeiras_24h", "evitar", "Evite esforço físico, bochechos fortes e fumar. O coágulo precisa ficar no lugar."],
      ["dias_2_3", "fazer", "Escove os outros dentes normalmente e, perto da região, com bastante cuidado."],
      ["dias_2_3", "fazer", "Se o dentista tiver prescrito medicação, use a medicação prescrita pelo seu dentista, exatamente como indicado."],
      ["dias_4_7", "fazer", "Volte aos poucos à alimentação habitual, conforme se sentir confortável."],
      ["depois", "fazer", "Compareça ao retorno marcado, se houver, para o dentista avaliar a cicatrização."],
      ["depois", "informacao", "A gengiva costuma levar algum tempo para fechar e o local pode parecer diferente nesse período."],
      ["depois", "procurar", "Dor forte e latejante que surge alguns dias depois, ou sensação de que o coágulo saiu do lugar: avise o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "extracao_siso",
    name: "Extração de siso",
    area: "Cirurgia",
    intro: "Foi retirado um dente do siso, com possível corte na gengiva e pontos. Inchaço e desconforto são comuns nos primeiros dias.",
    linhas: [
      ["primeiras_24h", "fazer", "Morda a gaze com firmeza, sem trocar de posição, pelo tempo que o dentista indicou."],
      ["primeiras_24h", "fazer", "Use compressa fria por fora do rosto, nos intervalos e do modo que o dentista orientou."],
      ["primeiras_24h", "fazer", "Descanse com a cabeça um pouco elevada e prefira alimentos frios ou mornos e pastosos."],
      ["primeiras_24h", "evitar", "Não cuspa com força, não use canudo e não mexa no local com a língua ou com objetos."],
      ["primeiras_24h", "evitar", "Evite esforço físico, sol forte, bebida alcoólica e cigarro, que atrapalham a cicatrização."],
      ["dias_2_3", "informacao", "O inchaço costuma ser maior nessa fase e depois melhora aos poucos. Algum roxo no rosto também pode aparecer."],
      ["dias_2_3", "fazer", "Mastigue do lado oposto e mantenha a alimentação macia, sem pedaços duros."],
      ["dias_2_3", "fazer", "Se o dentista tiver prescrito medicação, use a medicação prescrita pelo seu dentista, exatamente como indicado."],
      ["dias_4_7", "fazer", "Escove os dentes com cuidado, sem encostar a escova nos pontos, e faça a higiene que o dentista orientou."],
      ["depois", "fazer", "Compareça ao retorno marcado, se houver, para avaliar a cicatrização e os pontos."],
      ["depois", "procurar", "Dormência no lábio, queixo ou língua que não passa ou que parece aumentar: avise o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "implante",
    name: "Instalação de implante",
    area: "Implantes",
    intro: "Foi colocado um implante, uma peça que substitui a raiz do dente e precisa se integrar ao osso. Esse processo é gradual e depende dos seus cuidados.",
    linhas: [
      ["primeiras_24h", "fazer", "Use compressa fria por fora do rosto, nos intervalos e do modo que o dentista orientou."],
      ["primeiras_24h", "fazer", "Descanse, mantenha a cabeça um pouco elevada e prefira alimentos frios ou mornos e pastosos."],
      ["primeiras_24h", "evitar", "Não pressione nem mexa no local com a língua, o dedo ou objetos. Não puxe o lábio para olhar."],
      ["primeiras_24h", "evitar", "Evite esforço físico e fumar. O cigarro pode atrapalhar a integração do implante ao osso."],
      ["dias_2_3", "fazer", "Escove os outros dentes normalmente e a região do implante com cuidado, como o dentista ensinou."],
      ["dias_2_3", "fazer", "Se o dentista tiver prescrito medicação, use a medicação prescrita pelo seu dentista, exatamente como indicado."],
      ["dias_4_7", "fazer", "Mantenha a limpeza da região com escova macia e use apenas os produtos de higiene que o dentista indicou."],
      ["dias_4_7", "evitar", "Se houver prótese provisória sobre a região, use-a só como o dentista autorizou."],
      ["depois", "fazer", "Compareça às consultas de acompanhamento. O tempo de cicatrização do osso varia de pessoa para pessoa."],
      ["depois", "evitar", "Não morda alimentos duros nem force o implante antes de o dentista liberar."],
      ["depois", "procurar", "Dormência no lábio, queixo ou língua que não passa ou parece aumentar: avise o consultório."],
      ["depois", "procurar", "Implante ou peça que pareça solta, mexendo ou incomodando ao mastigar: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "enxerto_seio",
    name: "Enxerto ósseo ou levantamento do seio",
    area: "Implantes",
    intro: "Foi feito um procedimento para reforçar o osso da região, com enxerto ou levantamento do seio da face. O material precisa de tempo e calma para cicatrizar.",
    linhas: [
      ["primeiras_24h", "fazer", "Use compressa fria por fora do rosto, nos intervalos e do modo que o dentista orientou."],
      ["primeiras_24h", "fazer", "Descanse com a cabeça um pouco elevada e prefira alimentos frios ou mornos e pastosos."],
      ["primeiras_24h", "evitar", "Não assoe o nariz com força. Se precisar espirrar, deixe a boca aberta para aliviar a pressão."],
      ["primeiras_24h", "evitar", "Não pressione nem mexa no local. Não puxe o lábio para olhar. Evite esforço físico e fumar."],
      ["dias_2_3", "informacao", "Um pouco de secreção do nariz com traço de sangue pode aparecer nos primeiros dias. Avise o dentista se for intenso."],
      ["dias_2_3", "fazer", "Mantenha a alimentação macia e mastigue do lado oposto ao procedimento."],
      ["dias_2_3", "fazer", "Se o dentista tiver prescrito medicação, use a medicação prescrita pelo seu dentista, exatamente como indicado."],
      ["dias_4_7", "evitar", "Evite mergulho e mudanças bruscas de pressão, como viagem de avião, sem falar antes com o dentista."],
      ["depois", "fazer", "Compareça às consultas de acompanhamento. A cicatrização do osso é lenta e varia de pessoa para pessoa."],
      ["depois", "procurar", "Saída de pedacinhos do material pela boca, ou líquido passando do nariz para a boca: avise o consultório."],
      ["depois", "procurar", "Nariz entupido de um lado com dor ou pressão forte no rosto, que não melhora: entre em contato com o consultório."],
      ["depois", "informacao", "Algumas orientações valem só para o levantamento do seio. O dentista pode remover o que não se aplica ao seu caso."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "canal",
    name: "Tratamento de canal",
    area: "Endodontia",
    intro: "Foi feito o tratamento do canal do dente, que limpa e protege o interior da raiz. O dente pode ficar sensível por alguns dias.",
    linhas: [
      ["primeiras_24h", "fazer", "Espere a anestesia passar totalmente antes de comer. É fácil morder lábio, língua ou bochecha sem sentir."],
      ["primeiras_24h", "fazer", "Escove e passe fio dental normalmente, com cuidado na região do dente tratado."],
      ["primeiras_24h", "evitar", "Evite mastigar alimentos duros ou pegajosos com o dente tratado. Ele pode estar frágil."],
      ["dias_2_3", "informacao", "Sensibilidade ao mastigar ou um desconforto leve costuma aparecer e tende a diminuir aos poucos."],
      ["dias_2_3", "fazer", "Se o dentista tiver prescrito medicação, use a medicação prescrita pelo seu dentista, exatamente como indicado."],
      ["dias_4_7", "fazer", "Mastigue de preferência do outro lado até o dentista fazer a restauração final do dente."],
      ["dias_4_7", "procurar", "Restauração provisória que caiu ou quebrou: procure o consultório para proteger o dente."],
      ["depois", "fazer", "Volte para a restauração final ou a coroa no prazo combinado. Adiar pode deixar o dente mais exposto e frágil."],
      ["depois", "evitar", "Mesmo depois de restaurado, evite morder objetos duros com esse dente."],
      ["depois", "procurar", "Mordida que parece alta ou dor ao fechar a boca que continua: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "restauracao",
    name: "Restauração em resina",
    area: "Dentística",
    intro: "Foi feita uma restauração em resina para reconstruir parte do dente. A anestesia pode continuar fazendo efeito por um tempo depois da consulta.",
    linhas: [
      ["primeiras_24h", "fazer", "Espere a anestesia passar antes de comer, para não morder lábio, língua ou bochecha sem perceber."],
      ["primeiras_24h", "fazer", "Faça a higiene normalmente, com escova macia e fio dental, com cuidado perto do dente restaurado."],
      ["primeiras_24h", "evitar", "Evite alimentos muito duros e pegajosos com o dente restaurado nas primeiras horas."],
      ["dias_2_3", "informacao", "Sensibilidade ao frio, ao calor ou à mordida pode aparecer e costuma diminuir com o passar dos dias."],
      ["dias_2_3", "fazer", "Observe se a mordida está confortável. Se parecer alta ou diferente, avise o dentista para ajustar."],
      ["dias_4_7", "fazer", "Passe o fio dental com cuidado ao lado da restauração, sem puxá-lo para cima."],
      ["dias_4_7", "procurar", "Sensibilidade forte que não melhora, ou mordida que continua alta: entre em contato com o consultório."],
      ["depois", "fazer", "Faça revisões periódicas. O dentista confere se a restauração continua bem ajustada."],
      ["depois", "evitar", "Evite roer unhas, morder canetas e abrir embalagens com os dentes."],
      ["depois", "informacao", "Alimentos e bebidas que mancham, como café e vinho, podem escurecer a restauração com o tempo."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "raspagem",
    name: "Raspagem e tratamento da gengiva",
    area: "Periodontia",
    intro: "Foi feita uma limpeza profunda abaixo da gengiva para retirar placa e tártaro. A gengiva pode ficar sensível e sangrar um pouco nos primeiros dias.",
    linhas: [
      ["primeiras_24h", "fazer", "Espere a anestesia passar antes de comer e prefira alimentos macios, frios ou mornos."],
      ["primeiras_24h", "evitar", "Evite alimentos duros, muito quentes, picantes ou ácidos, que podem irritar a gengiva."],
      ["primeiras_24h", "evitar", "Evite fumar. O cigarro atrapalha a cicatrização da gengiva."],
      ["dias_2_3", "fazer", "Continue escovando com escova macia e movimentos suaves, inclusive perto da gengiva sensível."],
      ["dias_2_3", "fazer", "Use fio dental ou escovas interdentais como o dentista ensinou. A limpeza entre os dentes é essencial."],
      ["dias_2_3", "informacao", "Um pequeno sangramento ao escovar é comum no começo e costuma diminuir com a higiene regular."],
      ["dias_4_7", "fazer", "Se o dentista indicou algum enxaguante ou gel, use somente como foi orientado."],
      ["dias_4_7", "informacao", "Os dentes podem ficar mais sensíveis ao frio e parecer mais espaçados, porque a gengiva se ajusta."],
      ["depois", "fazer", "Mantenha a higiene diária e as consultas de manutenção no intervalo indicado pelo dentista."],
      ["depois", "procurar", "Sangramento ao escovar que aumenta ou não melhora depois de alguns dias: entre em contato com o consultório."],
      ["depois", "procurar", "Dente que parece mole ou sensibilidade muito forte: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "clareamento",
    name: "Clareamento",
    area: "Dentística",
    intro: "Foi feito ou iniciado o clareamento dos dentes. Eles podem ficar mais sensíveis por um tempo, e o resultado varia de pessoa para pessoa.",
    linhas: [
      ["primeiras_24h", "fazer", "Siga exatamente o modo de uso e o tempo de aplicação que o dentista indicou."],
      ["primeiras_24h", "fazer", "Escove com escova macia e creme dental suave, sem esfregar com força."],
      ["primeiras_24h", "evitar", "Nas primeiras 48 horas, evite o que mancha: café, chá, vinho, refrigerante escuro, molhos escuros e cigarro."],
      ["primeiras_24h", "evitar", "Evite alimentos e bebidas muito quentes ou muito gelados enquanto os dentes estiverem sensíveis."],
      ["dias_2_3", "informacao", "A sensibilidade costuma ser passageira e pode aparecer como pequenas pontadas ao tomar algo gelado ou ao respirar."],
      ["dias_2_3", "fazer", "Se a sensibilidade incomodar, avise o dentista. Ele pode ajustar o uso ou orientar produtos para isso."],
      ["dias_4_7", "fazer", "Mantenha a boa higiene diária. Dentes limpos tendem a manter melhor a cor."],
      ["dias_4_7", "informacao", "A cor pode mudar aos poucos e de forma diferente entre os dentes. Restaurações e coroas não clareiam."],
      ["depois", "informacao", "Com o tempo a cor pode escurecer de novo. O dentista avalia se um retoque é indicado."],
      ["depois", "procurar", "Dor forte ou que não passa, ou gengiva muito irritada, esbranquiçada ou ferida: avise o consultório."],
      ["depois", "procurar", "Sensibilidade que atrapalha comer ou dormir: entre em contato com o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "protese_provisorio",
    name: "Coroa, prótese fixa ou provisório",
    area: "Prótese",
    intro: "Foi colocada uma coroa, prótese fixa ou peça provisória sobre o dente preparado. O provisório é mais frágil e protege o dente até a peça final ficar pronta.",
    linhas: [
      ["primeiras_24h", "fazer", "Espere a anestesia passar antes de comer, para não morder lábio, língua ou bochecha sem perceber."],
      ["primeiras_24h", "fazer", "Escove normalmente, inclusive ao redor da peça, com cuidado e escova macia."],
      ["primeiras_24h", "fazer", "Ao usar fio dental, solte-o deslizando para o lado em vez de puxar para cima, para não soltar a peça."],
      ["primeiras_24h", "evitar", "Evite alimentos duros e pegajosos, como balas, chicletes e carnes difíceis, do lado da peça."],
      ["dias_2_3", "informacao", "Sensibilidade ao frio, ao calor ou à mordida pode acontecer e costuma diminuir aos poucos."],
      ["dias_2_3", "fazer", "Mastigue de preferência do outro lado até o dentista liberar o uso normal."],
      ["dias_4_7", "evitar", "Não cole a peça por conta própria, nem tente ajustá-la ou lixá-la em casa."],
      ["dias_4_7", "procurar", "Peça que soltou, quebrou ou saiu: guarde-a e procure o consultório o quanto antes."],
      ["depois", "fazer", "Compareça à consulta para colocar a peça final. Adiar pode deixar o dente desprotegido ou mudar de posição."],
      ["depois", "evitar", "Evite morder objetos duros ou abrir embalagens com a peça."],
      ["depois", "procurar", "Mordida que parece alta ou desconfortável que continua: entre em contato com o consultório para ajuste."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "aparelho",
    name: "Aparelho ortodôntico (colocação e manutenção)",
    area: "Ortodontia",
    intro: "Foi colocado ou ajustado o aparelho ortodôntico. Os dentes podem ficar doloridos e a boca precisa de um tempo para se acostumar.",
    linhas: [
      ["primeiras_24h", "fazer", "Prefira alimentos macios nos primeiros dias. O desconforto costuma ser maior logo após a colocação ou o ajuste."],
      ["primeiras_24h", "fazer", "Se alguma parte ferir a bochecha ou o lábio, use a cera ortodôntica, caso o dentista tenha fornecido."],
      ["primeiras_24h", "fazer", "Se precisar de medicação para o desconforto, use a medicação prescrita pelo seu dentista, exatamente como indicado."],
      ["primeiras_24h", "evitar", "Evite alimentos duros, pegajosos e de morder com os dentes da frente, como maçã inteira, balas e chicletes."],
      ["dias_2_3", "fazer", "Escove os dentes depois das refeições, inclusive ao redor dos braquetes e fios, com escova adequada para aparelho."],
      ["dias_2_3", "fazer", "Use fio dental com passador ou escovinhas interdentais, como o dentista ensinou."],
      ["dias_2_3", "informacao", "Pequenas feridas na boca são comuns no começo e costumam melhorar quando a boca se adapta."],
      ["dias_4_7", "evitar", "Não mexa nos fios nem tente entortar ou consertar peças do aparelho por conta própria."],
      ["dias_4_7", "procurar", "Braquete solto, fio saindo ou peça quebrada que fere a boca: entre em contato com o consultório."],
      ["depois", "fazer", "Compareça às consultas de manutenção. Faltar pode atrasar o tratamento."],
      ["depois", "procurar", "Ferida na boca que não melhora, mesmo usando a cera: avise o consultório."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "toxina",
    name: "Toxina botulínica",
    area: "Harmonização",
    intro: "Foi aplicada toxina botulínica para relaxar alguns músculos do rosto. O efeito costuma aparecer aos poucos e varia de pessoa para pessoa.",
    linhas: [
      ["primeiras_24h", "fazer", "Siga as orientações do profissional sobre deitar e sobre massagear a região nas primeiras horas."],
      ["primeiras_24h", "fazer", "Lave o rosto com delicadeza e evite maquiagem sobre os pontos da aplicação nas primeiras horas."],
      ["primeiras_24h", "evitar", "Não massageie nem pressione a região tratada, a menos que o profissional tenha indicado."],
      ["primeiras_24h", "evitar", "Evite exercício intenso e calor forte, como sauna, no primeiro dia ou pelo tempo que o profissional orientar."],
      ["dias_2_3", "informacao", "Pequenas marcas vermelhas ou roxas nos pontos da aplicação podem aparecer e costumam sumir sozinhas."],
      ["dias_2_3", "informacao", "O efeito costuma aparecer aos poucos, ao longo de alguns dias, e pode demorar para ficar completo."],
      ["dias_4_7", "informacao", "O resultado varia de pessoa para pessoa. Ajustes devem ser avaliados e feitos apenas pelo profissional."],
      ["dias_4_7", "procurar", "Pálpebra caída, visão dupla ou rosto que parece muito torto: entre em contato com o consultório."],
      ["primeiras_24h", "procurar", "Dificuldade para engolir, falar ou respirar: vá ao pronto-socorro imediatamente e avise o profissional."],
      ["depois", "fazer", "Compareça à revisão marcada. O profissional avalia o resultado e se há necessidade de ajuste."],
      ["depois", "informacao", "O efeito não é permanente. O intervalo para uma nova aplicação é definido pelo profissional."],
      ["depois", "informacao", APOIO],
    ],
  },
  {
    key: "preenchimento",
    name: "Preenchimento com ácido hialurônico",
    area: "Harmonização",
    intro: "Foi aplicado ácido hialurônico para preencher ou dar contorno a uma região do rosto. Um pouco de inchaço é esperado nos primeiros dias.",
    linhas: [
      ["primeiras_24h", "fazer", "Lave o rosto com delicadeza. Use compressa fria apenas se o profissional indicar, sem pressionar a região."],
      ["primeiras_24h", "fazer", "Mantenha a cabeça um pouco elevada ao deitar, se isso for confortável e o profissional concordar."],
      ["primeiras_24h", "evitar", "Não massageie nem pressione a região tratada, a menos que o profissional tenha indicado."],
      ["primeiras_24h", "evitar", "Evite exercício intenso, calor forte, como sauna, e bebida alcoólica no primeiro dia ou como o profissional orientar."],
      ["primeiras_24h", "procurar", "Dor forte, pele pálida ou manchas que se espalham pela região tratada: entre em contato imediato com o profissional."],
      ["dias_2_3", "informacao", "Inchaço leve, pequenas manchas roxas e sensibilidade ao toque são esperados e costumam melhorar aos poucos."],
      ["dias_2_3", "informacao", "Pequenas irregularidades podem ser sentidas no início e costumam se acomodar. Não tente corrigir sozinho."],
      ["dias_4_7", "fazer", "Proteja a pele do sol com filtro solar e evite exposição intensa na região tratada."],
      ["dias_4_7", "procurar", "Vermelhidão intensa e quente, caroços doloridos ou assimetria evidente: entre em contato com o consultório."],
      ["depois", "fazer", "Compareça à revisão marcada. O profissional avalia o resultado e se há necessidade de ajuste."],
      ["depois", "informacao", "O resultado e o tempo que ele dura variam de pessoa para pessoa. O profissional orienta eventuais retoques."],
      ["depois", "procurar", "Alteração na visão ou dor forte nos olhos após a aplicação: vá ao pronto-socorro imediatamente."],
      ["depois", "informacao", APOIO],
    ],
  },
];

function montar(spec: Spec): Omit<PostopTemplate, "id" | "createdAt" | "reviewedBy" | "reviewedAt"> {
  const contadores = new Map<string, number>();
  const blocks: PostopBlock[] = [...spec.linhas, ...PROCURAR_COMUNS].map(([period, kind, text]) => {
    const base = `${spec.key}-${SUFIXO[period]}-${kind}`;
    const n = (contadores.get(base) ?? 0) + 1;
    contadores.set(base, n);
    return { id: `${base}-${n}`, period, kind, text };
  });
  return { key: spec.key, name: spec.name, area: spec.area, intro: spec.intro, blocks };
}

export const POSOP_MODELOS: Omit<PostopTemplate, "id" | "createdAt" | "reviewedBy" | "reviewedAt">[] = SPECS.map(montar);

/** O que o profissional marca ao emitir: dentes, arcadas ou nada. */
export const POSOP_TARGET: Record<string, Alvo> = {
  extracao_simples: "tooth",
  extracao_siso: "tooth",
  implante: "tooth",
  enxerto_seio: "tooth",
  canal: "tooth",
  restauracao: "tooth",
  raspagem: "arch",
  clareamento: "arch",
  protese_provisorio: "tooth",
  aparelho: "arch",
  toxina: "none",
  preenchimento: "none",
};
