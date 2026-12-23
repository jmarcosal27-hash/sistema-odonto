-- Orientações de pós-operatório (modelos + documentos entregues ao paciente) e revisão dos modelos de anamnese. Idempotente. Não remove dados.
-- NÃO FOI APLICADA em produção (só em banco de teste descartável): revise antes de rodar. Depende de clinics, patients, appointments, anamnesis_templates e das funções is_member/has_role/can_write.
-- ATENÇÃO: o sistema nunca sugere medicamento nem dose. O campo "medication" é texto transcrito pelo profissional em cada documento.

-- (a) Revisão profissional dos modelos de anamnese (quem revisou e quando). Nulo = ainda não revisado.
-- O carimbo é protegido por gatilho (seção f): só dono/dentista carimba, a data é do servidor e o usuário fica registrado.
alter table anamnesis_templates add column if not exists reviewed_by text;
alter table anamnesis_templates add column if not exists reviewed_at timestamptz;
alter table anamnesis_templates add column if not exists reviewed_by_user uuid; -- auth.uid() de quem carimbou (rastro; sem FK para não travar a exclusão de usuário)
alter table anamnesis_templates add column if not exists updated_by uuid;       -- auth.uid() da última edição de conteúdo
alter table anamnesis_templates add column if not exists updated_at timestamptz not null default now();
alter table anamnesis_templates add column if not exists key text;              -- chave estável de modelo da casa (ex. 'padrao_v2'); nulo = modelo próprio
create unique index if not exists anamnesis_templates_clinic_key_uq on anamnesis_templates (clinic_id, key) where key is not null;

-- Dentes FDI válidos: permanentes 11-18, 21-28, 31-38, 41-48; decíduos 51-55, 61-65, 71-75, 81-85. Sem elementos nulos, no máximo 52 dentes.
-- Imutável e sem acesso a tabelas, por isso pode ser usada em CHECK.
create or replace function postop_valid_teeth(t integer[]) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select t is not null
    and cardinality(t) <= 52
    and not exists (
      select 1 from unnest(t) as x
      where x is null
        or not ((x / 10 between 1 and 4 and x % 10 between 1 and 8) or (x / 10 between 5 and 8 and x % 10 between 1 and 5))
    )
$$;

-- Blocos de orientação: array de até 40 itens; cada item é objeto com id (texto 1-64), period e kind nos valores de lib/types.ts
-- (PostopPeriod / PostopBlockKind) e text (texto 1-400 letras, não só espaços). CASE evita medir algo que não é array.
create or replace function postop_valid_blocks(b jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select case
    when b is null or jsonb_typeof(b) <> 'array' then false
    when jsonb_array_length(b) > 40 or octet_length(b::text) > 60000 then false
    else not exists (
      select 1 from jsonb_array_elements(b) as e(x)
      where jsonb_typeof(e.x) <> 'object'
        or jsonb_typeof(e.x -> 'id') is distinct from 'string'
        or char_length(e.x ->> 'id') not between 1 and 64
        or jsonb_typeof(e.x -> 'period') is distinct from 'string'
        or (e.x ->> 'period') not in ('primeiras_24h', 'dias_2_3', 'dias_4_7', 'depois')
        or jsonb_typeof(e.x -> 'kind') is distinct from 'string'
        or (e.x ->> 'kind') not in ('fazer', 'evitar', 'procurar', 'informacao')
        or jsonb_typeof(e.x -> 'text') is distinct from 'string'
        or char_length(e.x ->> 'text') not between 1 and 400
        or btrim(e.x ->> 'text') = ''
    )
  end
$$;

-- (b) Modelos de orientação. Os da casa têm "key" estável; os próprios da clínica têm key nula.
create table if not exists postop_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  key text check (key is null or char_length(key) between 1 and 60),
  name text not null check (char_length(name) between 1 and 120),
  area text not null default '' check (char_length(area) <= 120),
  intro text not null default '' check (char_length(intro) <= 2000),
  -- lista de blocos (jsonb array, no máximo 40 e 60 mil caracteres); CASE evita erro ao medir algo que não é array
  blocks jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(blocks) = 'array' then jsonb_array_length(blocks) <= 40 and octet_length(blocks::text) <= 60000 else false end
  ),
  reviewed_by text check (reviewed_by is null or char_length(reviewed_by) <= 120),
  reviewed_at timestamptz,
  reviewed_by_user uuid, -- auth.uid() de quem carimbou (preenchido pelo gatilho)
  updated_by uuid,       -- auth.uid() da última edição de conteúdo (gatilho)
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
-- Para bancos que já tinham a versão anterior desta tabela.
alter table postop_templates add column if not exists reviewed_by_user uuid;
alter table postop_templates add column if not exists updated_by uuid;
alter table postop_templates add column if not exists updated_at timestamptz not null default now();
create unique index if not exists postop_templates_clinic_key_uq on postop_templates (clinic_id, key) where key is not null;
create index if not exists postop_templates_clinic_idx on postop_templates (clinic_id);

-- (c) Documento entregue ao paciente. Guarda cópia do texto (nome, intro, blocos): mudar o modelo depois não altera o que já foi dado.
create table if not exists postop_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  template_id uuid references postop_templates(id) on delete set null,
  template_name text not null default '' check (char_length(template_name) <= 120),
  procedure_label text not null default '' check (char_length(procedure_label) <= 200),
  teeth integer[] not null default '{}' check (postop_valid_teeth(teeth)),
  arches text[] not null default '{}' check (cardinality(arches) <= 2 and arches <@ array['superior', 'inferior']::text[]),
  intro text not null default '' check (char_length(intro) <= 2000),
  blocks jsonb not null default '[]'::jsonb check (
    case when jsonb_typeof(blocks) = 'array' then jsonb_array_length(blocks) <= 40 and octet_length(blocks::text) <= 60000 else false end
  ),
  medication text check (medication is null or char_length(medication) <= 2000), -- transcrita pelo profissional; nunca sugerida
  return_on date,
  return_time time,
  appointment_id uuid references appointments(id) on delete set null,
  note text check (note is null or char_length(note) <= 1000),
  issued_on date not null,
  delivered_at timestamptz, -- preenchido = entregue = imutável (sempre now() do servidor, definido pelo guard)
  professional_name text check (professional_name is null or char_length(professional_name) <= 120),
  created_by uuid default auth.uid(), -- quem criou o rascunho (guard impede troca)
  delivered_by uuid,                  -- quem entregou (guard: auth.uid() na entrega)
  -- Selo de revisão do modelo NO MOMENTO da entrega (cópia): apagar ou editar o modelo depois não muda o que foi entregue.
  template_reviewed_by text check (template_reviewed_by is null or char_length(template_reviewed_by) <= 120),
  template_reviewed_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table postop_records add column if not exists created_by uuid default auth.uid();
alter table postop_records add column if not exists delivered_by uuid;
alter table postop_records add column if not exists template_reviewed_by text;
alter table postop_records add column if not exists template_reviewed_at timestamptz;
alter table postop_records add column if not exists updated_at timestamptz not null default now();

-- Restrições novas (nomeadas, criadas só se faltarem): blocos bem formados nas duas tabelas e carimbo sempre completo ou ausente.
do $$
declare c record;
begin
  for c in select * from (values
    ('postop_templates', 'postop_templates_blocks_ck', 'postop_valid_blocks(blocks)'),
    ('postop_records', 'postop_records_blocks_ck', 'postop_valid_blocks(blocks)'),
    ('postop_templates', 'postop_templates_review_ck', '(reviewed_by is null) = (reviewed_at is null)'),
    ('anamnesis_templates', 'anamnesis_templates_review_ck', '(reviewed_by is null) = (reviewed_at is null)'),
    ('anamnesis_templates', 'anamnesis_templates_reviewed_by_len_ck', 'reviewed_by is null or char_length(reviewed_by) <= 120'),
    ('anamnesis_templates', 'anamnesis_templates_key_len_ck', 'key is null or char_length(key) between 1 and 60'),
    ('postop_records', 'postop_records_snapshot_ck', '(template_reviewed_by is null) = (template_reviewed_at is null) and (template_reviewed_at is null or delivered_at is not null)')
  ) as v(tbl, cname, expr) loop
    if not exists (select 1 from pg_constraint where conname = c.cname and conrelid = ('public.' || c.tbl)::regclass) then
      execute format('alter table %I add constraint %I check (%s)', c.tbl, c.cname, c.expr);
    end if;
  end loop;
end $$;
create index if not exists postop_records_clinic_patient_idx on postop_records (clinic_id, patient_id, issued_on desc);
create index if not exists postop_records_patient_idx on postop_records (patient_id);
create index if not exists postop_records_template_idx on postop_records (template_id) where template_id is not null;
create index if not exists postop_records_appointment_idx on postop_records (appointment_id) where appointment_id is not null;

-- (d) RLS: leitura para membros; escrita só owner/dentist com acesso em vigor (can_write). Nada para anon.
alter table postop_templates enable row level security;
alter table postop_records enable row level security;
revoke all on postop_templates, postop_records from anon, authenticated;
grant select, insert, update, delete on postop_templates to authenticated;
grant select, insert, update, delete on postop_records to authenticated; -- apagar só rascunho: o gatilho bloqueia o entregue

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_templates' and policyname = 'postop_templates_read') then
    create policy postop_templates_read on postop_templates for select to authenticated using (is_member(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_templates' and policyname = 'postop_templates_insert') then
    create policy postop_templates_insert on postop_templates for insert to authenticated with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_templates' and policyname = 'postop_templates_update') then
    create policy postop_templates_update on postop_templates for update to authenticated
      using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_templates' and policyname = 'postop_templates_delete') then
    create policy postop_templates_delete on postop_templates for delete to authenticated using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_records' and policyname = 'postop_records_read') then
    create policy postop_records_read on postop_records for select to authenticated using (is_member(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_records' and policyname = 'postop_records_insert') then
    create policy postop_records_insert on postop_records for insert to authenticated with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_records' and policyname = 'postop_records_update') then
    create policy postop_records_update on postop_records for update to authenticated
      using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'postop_records' and policyname = 'postop_records_delete') then
    create policy postop_records_delete on postop_records for delete to authenticated using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
end $$;

-- (e) Guard do documento: integridade entre clínicas, regras de entrega e imutabilidade depois de entregue.
-- Na transição para entregue (UPDATE ou INSERT já entregue; ambos passam pelas mesmas regras):
--   exige ao menos 1 bloco, procedimento preenchido e retorno não anterior à data da orientação;
--   delivered_at := now() (o cliente não escolhe a data) e delivered_by := auth.uid();
--   grava o selo de revisão do modelo vigente (template_reviewed_by/at) como cópia: se o modelo for apagado ou editado depois, o selo entregue não muda.
-- Fora da entrega, os campos de selo/autoria enviados pelo cliente são descartados.
create or replace function postop_records_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare n postop_records%rowtype; delivering boolean; rb text; ra timestamptz;
begin
  if tg_op = 'DELETE' then
    -- Entregue não se apaga (correção = novo registro). Exceção: remoção em cascata (paciente/clínica excluídos), que roda em gatilho aninhado.
    if old.delivered_at is not null and pg_trigger_depth() = 1 then
      raise exception 'Orientação já entregue ao paciente não pode ser apagada: crie uma nova.' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.delivered_at is not null then
      -- Única alteração tolerada num entregue: o banco zerar template_id/appointment_id quando o modelo ou o agendamento é excluído (ON DELETE SET NULL, gatilho aninhado).
      if pg_trigger_depth() > 1 then
        n := new; n.template_id := old.template_id; n.appointment_id := old.appointment_id;
        if n is not distinct from old and (new.template_id is null or new.template_id = old.template_id) and (new.appointment_id is null or new.appointment_id = old.appointment_id) then
          return new;
        end if;
      end if;
      raise exception 'Orientação já entregue ao paciente não pode ser alterada: crie uma nova.' using errcode = 'P0001';
    end if;
    -- Rascunho: identidade e autoria fixas.
    if new.clinic_id <> old.clinic_id or new.patient_id <> old.patient_id then
      raise exception 'Clínica e paciente da orientação não podem ser trocados.' using errcode = 'P0001';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
  else
    -- INSERT: o autor é quem está logado (superusuário/migração sem auth.uid() mantém o valor informado).
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.updated_at := now();
  end if;

  -- Vínculos têm de ser da mesma clínica (a RLS não vê isso; o FK sozinho aceitaria outra clínica).
  if tg_op = 'INSERT' or new.patient_id is distinct from old.patient_id then
    if not exists (select 1 from patients p where p.id = new.patient_id and p.clinic_id = new.clinic_id) then
      raise exception 'Paciente de outra clínica.' using errcode = 'P0001';
    end if;
  end if;
  if new.template_id is not null and (tg_op = 'INSERT' or new.template_id is distinct from old.template_id) then
    if not exists (select 1 from postop_templates t where t.id = new.template_id and t.clinic_id = new.clinic_id) then
      raise exception 'Modelo de outra clínica.' using errcode = 'P0001';
    end if;
  end if;
  if new.appointment_id is not null and (tg_op = 'INSERT' or new.appointment_id is distinct from old.appointment_id) then
    if not exists (select 1 from appointments a where a.id = new.appointment_id and a.clinic_id = new.clinic_id) then
      raise exception 'Agendamento de outra clínica.' using errcode = 'P0001';
    end if;
  end if;

  delivering := new.delivered_at is not null; -- aqui o antigo nunca está entregue (UPDATE de entregue já saiu acima)
  if delivering then
    if jsonb_typeof(new.blocks) <> 'array' or jsonb_array_length(new.blocks) = 0 then
      raise exception 'Orientação sem itens não pode ser entregue: inclua ao menos uma orientação.' using errcode = 'P0001';
    end if;
    if btrim(coalesce(new.procedure_label, '')) = '' then
      raise exception 'Informe o procedimento antes de entregar a orientação.' using errcode = 'P0001';
    end if;
    if new.return_on is not null and new.return_on < new.issued_on then
      raise exception 'A data do retorno não pode ser anterior à data da orientação.' using errcode = 'P0001';
    end if;
    new.delivered_at := now();
    new.delivered_by := auth.uid();
    new.template_reviewed_by := null; new.template_reviewed_at := null;
    if new.template_id is not null then
      select t.reviewed_by, t.reviewed_at into rb, ra from postop_templates t where t.id = new.template_id;
      if rb is not null and ra is not null then new.template_reviewed_by := rb; new.template_reviewed_at := ra; end if;
    end if;
  else
    new.delivered_by := null;
    new.template_reviewed_by := null; new.template_reviewed_at := null;
  end if;
  return new;
end $$;
drop trigger if exists postop_records_guard on postop_records;
create trigger postop_records_guard before insert or update or delete on postop_records for each row execute function postop_records_guard();

-- (f) Selo de revisão dos modelos (orientações e anamnese). Regras no banco, sem depender do cliente:
--   * carimbar (reviewed_by/reviewed_at novos ou alterados) exige ser owner/dentist ATIVO da clínica; senão erro;
--   * reviewed_at é sempre now() do servidor e reviewed_by_user := auth.uid(); reviewed_by é o nome digitado pelo revisor (texto), agora ligado ao usuário;
--   * mudar o conteúdo (nome/área/abertura/blocos; ou nome/perguntas) sem carimbo novo ZERA o selo (reviewed_by/at/by_user);
--   * carimbo pela metade no UPDATE (só nome, sem data) é descartado (zera); INSERT com qualquer campo de carimbo vale só para owner/dentist e passa pelas mesmas regras;
--   * updated_by/updated_at registram a última edição de conteúdo.
-- AUTO-APROVAÇÃO: NÃO é bloqueada de propósito (clínica de 1 dentista é o caso comum). O rastro fica em reviewed_by_user (quem aprovou)
-- e updated_by (quem editou por último): quem audita compara os dois. Retirar o selo (zerar) é permitido a quem já pode editar o modelo.
create or replace function postop_templates_review_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare content_changed boolean; stamp_sent boolean;
begin
  new.reviewed_by := nullif(btrim(new.reviewed_by), '');
  if tg_op = 'INSERT' then
    stamp_sent := new.reviewed_by is not null or new.reviewed_at is not null or new.reviewed_by_user is not null;
    content_changed := true;
  else
    content_changed := (new.name, new.area, new.intro, new.blocks) is distinct from (old.name, old.area, old.intro, old.blocks);
    -- gesto de carimbar = mandar uma data de revisão nova/diferente. Data nula = intenção de retirar o selo (zera, abaixo). Nome em branco com data = erro.
    stamp_sent := new.reviewed_at is not null and (new.reviewed_by, new.reviewed_at) is distinct from (old.reviewed_by, old.reviewed_at);
  end if;

  if stamp_sent then
    if not has_role(new.clinic_id, array['owner', 'dentist']) then
      raise exception 'Só o dono ou um dentista da clínica pode carimbar a revisão do modelo.' using errcode = 'P0001';
    end if;
    if new.reviewed_by is null then
      raise exception 'Informe quem está revisando o modelo.' using errcode = 'P0001';
    end if;
    new.reviewed_at := now();
    new.reviewed_by_user := auth.uid();
  elsif tg_op = 'INSERT' or content_changed or new.reviewed_by is null or new.reviewed_at is null then
    new.reviewed_by := null; new.reviewed_at := null; new.reviewed_by_user := null;
  else
    new.reviewed_by_user := old.reviewed_by_user; -- carimbo intocado: o rastro não pode ser trocado
  end if;
  if content_changed then new.updated_by := auth.uid(); new.updated_at := now(); end if;
  return new;
end $$;
drop trigger if exists postop_templates_review_guard on postop_templates;
create trigger postop_templates_review_guard before insert or update on postop_templates for each row execute function postop_templates_review_guard();

create or replace function anamnesis_templates_review_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare content_changed boolean; stamp_sent boolean;
begin
  new.reviewed_by := nullif(btrim(new.reviewed_by), '');
  if tg_op = 'INSERT' then
    stamp_sent := new.reviewed_by is not null or new.reviewed_at is not null or new.reviewed_by_user is not null;
    content_changed := true;
  else
    content_changed := (new.name, new.questions) is distinct from (old.name, old.questions);
    -- gesto de carimbar = mandar uma data de revisão nova/diferente. Data nula = intenção de retirar o selo (zera, abaixo). Nome em branco com data = erro.
    stamp_sent := new.reviewed_at is not null and (new.reviewed_by, new.reviewed_at) is distinct from (old.reviewed_by, old.reviewed_at);
  end if;

  if stamp_sent then
    if not has_role(new.clinic_id, array['owner', 'dentist']) then
      raise exception 'Só o dono ou um dentista da clínica pode carimbar a revisão do modelo.' using errcode = 'P0001';
    end if;
    if new.reviewed_by is null then
      raise exception 'Informe quem está revisando o modelo.' using errcode = 'P0001';
    end if;
    new.reviewed_at := now();
    new.reviewed_by_user := auth.uid();
  elsif tg_op = 'INSERT' or content_changed or new.reviewed_by is null or new.reviewed_at is null then
    new.reviewed_by := null; new.reviewed_at := null; new.reviewed_by_user := null;
  else
    new.reviewed_by_user := old.reviewed_by_user;
  end if;
  if content_changed then new.updated_by := auth.uid(); new.updated_at := now(); end if;
  return new;
end $$;
drop trigger if exists anamnesis_templates_review_guard on anamnesis_templates;
create trigger anamnesis_templates_review_guard before insert or update on anamnesis_templates for each row execute function anamnesis_templates_review_guard();

-- Funções de gatilho não são para chamar pela API: "revoke ... from public" não tira o EXECUTE do anon/authenticated no Supabase, por isso o revoke explícito.
revoke execute on function postop_records_guard() from public, anon, authenticated;
revoke execute on function postop_templates_review_guard() from public, anon, authenticated;
revoke execute on function anamnesis_templates_review_guard() from public, anon, authenticated;
