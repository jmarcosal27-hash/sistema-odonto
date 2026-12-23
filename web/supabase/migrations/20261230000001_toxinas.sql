-- Marcas de toxina da clínica (dados da bula cadastrados pela própria clínica) + dose opcional por ponto do faceograma. Idempotente. Não remove dados.
-- NÃO FOI APLICADA em produção (só em banco de teste descartável): revise antes de rodar. Depende de clinics, plan_items, hof_marks_valid e das funções is_member/has_role/can_write.
-- ATENÇÃO: NENHUM número clínico vem pré-cadastrado. Frasco, diluições e fator são digitados pela clínica a partir da bula; a marca só é usada
-- na calculadora depois de "conferida" por dono/dentista (selo protegido por gatilho, seção d).

-- PRÉ-FLIGHT (somente leitura; rode ANTES de aplicar e confira): os limites novos de tamanho de hof_marks_valid valem para linhas existentes de plan_items.
--   select count(*) filter (where hof_marks::text like '%"dose"%') as com_dose, max(octet_length(hof_marks::text)) as maior from plan_items;
--   Esperado: com_dose = 0 e maior muito menor que 60000. Se "maior" chegar perto de 60000, NÃO aplique sem avaliar.

-- (a) Diluições: array de 1 a 4 itens {label: texto 1-40, sem caracteres de controle e sem repetir (minúsculas, aparado), ml: número entre 0,01 e 100 com até 2 casas}.
-- Texto total até 2000 bytes (impede itens com chaves extras gigantes). Imutável e sem acesso a tabelas, por isso pode ser usada em CHECK.
-- CASE (em ordem) evita converter para número algo que não é número (a ordem de avaliação do OR/EXISTS não é garantida em SQL).
create or replace function toxin_valid_dilutions(d jsonb) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select case
    when d is null or jsonb_typeof(d) <> 'array' then false
    when octet_length(d::text) > 2000 then false
    when jsonb_array_length(d) not between 1 and 4 then false
    when exists (
      select 1 from jsonb_array_elements(d) as e(x)
      where jsonb_typeof(e.x) <> 'object'
        or jsonb_typeof(e.x -> 'label') is distinct from 'string'
        or char_length(e.x ->> 'label') not between 1 and 40
        or btrim(e.x ->> 'label') = ''
        or (e.x ->> 'label') ~ '[[:cntrl:]]'
        or jsonb_typeof(e.x -> 'ml') is distinct from 'number'
        or case when jsonb_typeof(e.x -> 'ml') = 'number'
                then not ((e.x ->> 'ml')::numeric >= 0.01 and (e.x ->> 'ml')::numeric <= 100 and (e.x ->> 'ml')::numeric = round((e.x ->> 'ml')::numeric, 2))
                else true end
    ) then false
    -- rótulos repetidos na mesma marca (sem diferenciar maiúsculas nem espaços nas pontas)
    when (select count(*) <> count(distinct lower(btrim(e.x ->> 'label'))) from jsonb_array_elements(d) as e(x)) then false
    else true
  end
$$;

-- (b) Marcas de toxina.
create table if not exists toxin_brands (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80 and name !~ '[[:cntrl:]]'),
  vial_units numeric(10,2) not null check (vial_units > 0 and vial_units <= 100000),
  dilutions jsonb not null check (toxin_valid_dilutions(dilutions)),
  unit_factor numeric(8,4) not null default 1 check (unit_factor between 0.01 and 100),
  notes text check (notes is null or char_length(notes) <= 500),
  verified_by text check (verified_by is null or char_length(verified_by) <= 120),
  verified_at timestamptz,
  verified_by_user uuid, -- auth.uid() de quem conferiu (preenchido pelo gatilho; sem FK para não travar a exclusão de usuário)
  updated_by uuid,       -- auth.uid() da última edição (gatilho)
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check ((verified_by is null) = (verified_at is null))
);
-- Tabela já existente (criada antes desta versão): garante também a regra de "sem caracteres de controle no nome" (idempotente).
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.toxin_brands'::regclass and conname = 'toxin_brands_name_nocntrl') then
    alter table toxin_brands add constraint toxin_brands_name_nocntrl check (name !~ '[[:cntrl:]]');
  end if;
end $$;
-- Nome único por clínica sem diferenciar maiúsculas.
create unique index if not exists toxin_brands_clinic_name_uq on toxin_brands (clinic_id, lower(name));

-- (c) RLS: leitura para membros; escrita só dono/dentista com acesso em vigor (can_write). Nada para anon.
alter table toxin_brands enable row level security;
revoke all on toxin_brands from anon, authenticated;
grant select, insert, update, delete on toxin_brands to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'toxin_brands' and policyname = 'toxin_brands_read') then
    create policy toxin_brands_read on toxin_brands for select to authenticated using (is_member(clinic_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'toxin_brands' and policyname = 'toxin_brands_insert') then
    create policy toxin_brands_insert on toxin_brands for insert to authenticated with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'toxin_brands' and policyname = 'toxin_brands_update') then
    create policy toxin_brands_update on toxin_brands for update to authenticated
      using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'toxin_brands' and policyname = 'toxin_brands_delete') then
    create policy toxin_brands_delete on toxin_brands for delete to authenticated using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
end $$;

-- (d) Selo de conferência da marca. Regras no banco, sem depender do cliente:
--   * conferir (verified_by/verified_at novos ou alterados) exige ser owner/dentist ATIVO da clínica; senão erro;
--   * verified_at é sempre now() do servidor e verified_by_user := auth.uid(); verified_by é o nome digitado por quem conferiu;
--   * mudar os NÚMEROS (nome, frasco, diluições, fator) sem conferência nova ZERA o selo (verified_by/at/by_user);
--   * mudar só as observações (notes) mantém o selo;
--   * carimbo pela metade no UPDATE (só nome, sem data) é descartado; INSERT com carimbo vale só para owner/dentist e passa pelas mesmas regras;
--   * a clínica de uma marca não troca; updated_by/updated_at registram a última edição de conteúdo (números ou observações);
--   * created_at é sempre now() no INSERT e nunca muda no UPDATE; updated_by/updated_at enviados pelo cliente são ignorados quando o conteúdo não mudou
--     (conferir NÃO muda updated_at: é isso que permite a conferência otimista do app, "só confere se updated_at ainda é o que a tela mostrava").
-- AUTO-CONFERÊNCIA: não é bloqueada de propósito (clínica de 1 dentista é o caso comum); o rastro fica em verified_by_user e updated_by.
create or replace function toxin_brands_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare numbers_changed boolean; content_changed boolean; stamp_sent boolean;
begin
  new.name := btrim(new.name);
  new.verified_by := nullif(btrim(new.verified_by), '');
  if tg_op = 'INSERT' then
    new.created_at := now();
    stamp_sent := new.verified_by is not null or new.verified_at is not null or new.verified_by_user is not null;
    numbers_changed := true;
    content_changed := true;
  else
    if new.clinic_id <> old.clinic_id then
      raise exception 'A clínica de uma marca não pode ser trocada.' using errcode = 'P0001';
    end if;
    new.created_at := old.created_at;
    numbers_changed := (new.name, new.vial_units, new.dilutions, new.unit_factor) is distinct from (old.name, old.vial_units, old.dilutions, old.unit_factor);
    content_changed := numbers_changed or new.notes is distinct from old.notes;
    -- gesto de conferir = mandar uma data de conferência nova/diferente. Data nula = intenção de retirar o selo (zera, abaixo). Nome em branco com data = erro.
    stamp_sent := new.verified_at is not null and (new.verified_by, new.verified_at) is distinct from (old.verified_by, old.verified_at);
  end if;

  if stamp_sent then
    if not has_role(new.clinic_id, array['owner', 'dentist']) then
      raise exception 'Só o dono ou um dentista da clínica pode conferir a marca.' using errcode = 'P0001';
    end if;
    if new.verified_by is null then
      raise exception 'Informe quem está conferindo a marca.' using errcode = 'P0001';
    end if;
    new.verified_at := now();
    new.verified_by_user := auth.uid();
  elsif tg_op = 'INSERT' or numbers_changed or new.verified_by is null or new.verified_at is null then
    new.verified_by := null; new.verified_at := null; new.verified_by_user := null;
  else
    new.verified_by_user := old.verified_by_user; -- selo intocado: o rastro não pode ser trocado
  end if;
  if content_changed then
    new.updated_by := auth.uid(); new.updated_at := now();
  else
    new.updated_by := old.updated_by; new.updated_at := old.updated_at; -- só o conteúdo muda o carimbo de edição
  end if;
  return new;
end $$;
drop trigger if exists toxin_brands_guard on toxin_brands;
create trigger toxin_brands_guard before insert or update on toxin_brands for each row execute function toxin_brands_guard();

-- Função de gatilho não é para chamar pela API: "revoke ... from public" não tira o EXECUTE do anon/authenticated no Supabase, por isso o revoke explícito.
revoke execute on function toxin_brands_guard() from public, anon, authenticated;

-- (e) Dose opcional por marca do faceograma (HofShape.dose, em unidades). Mesma validação de 20261116000001, MAIS:
--   dose, se presente, é número maior que 0 e no máximo 9999, com no máximo 2 casas decimais. Ausente (ou null) continua válido: marcas antigas não mudam.
-- Tamanho: o texto do array inteiro precisa ter no máximo 60000 bytes (100 marcas cabem com folga; impede chaves extras gigantes).
-- Continua imutável (usada em CHECK de plan_items) e agora com search_path fixo também em pg_temp.
create or replace function hof_marks_valid(m jsonb) returns boolean
language plpgsql immutable set search_path = public, pg_temp as $$
declare e jsonb; p jsonb; need integer; d numeric;
begin
  if jsonb_typeof(m) is distinct from 'array' then return false; end if;
  if octet_length(m::text) > 60000 then return false; end if;
  if jsonb_array_length(m) > 100 then return false; end if;
  for e in select * from jsonb_array_elements(m) loop
    if jsonb_typeof(e) is distinct from 'object' then return false; end if;
    if coalesce(e->>'kind', '') not in ('point', 'arrow', 'line') then return false; end if;
    if jsonb_typeof(e->'points') is distinct from 'array' then return false; end if;
    need := case when e->>'kind' = 'point' then 1 else 2 end;
    if jsonb_array_length(e->'points') <> need then return false; end if;
    for p in select * from jsonb_array_elements(e->'points') loop
      if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) <> 2 then return false; end if;
      if jsonb_typeof(p->0) is distinct from 'number' or jsonb_typeof(p->1) is distinct from 'number' then return false; end if;
      if (p->>0)::numeric not between 0 and 300 or (p->>1)::numeric not between 0 and 400 then return false; end if;
    end loop;
    if e ? 'dose' and jsonb_typeof(e->'dose') <> 'null' then
      if jsonb_typeof(e->'dose') <> 'number' then return false; end if;
      d := (e->>'dose')::numeric;
      if d <= 0 or d > 9999 or d <> round(d, 2) then return false; end if;
    end if;
  end loop;
  return true;
end $$;
