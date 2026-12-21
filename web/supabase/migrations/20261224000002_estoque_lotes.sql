-- Estoque por lote e validade (WP-15). Idempotente. Não remove dados. NÃO FOI APLICADA em nenhum projeto: revise antes de rodar.
--
--  * Quantidades INTEIRAS na menor unidade. O saldo NÃO é coluna: é a soma de inventory_movements (o histórico é a origem do saldo).
--  * Movimentações não se editam nem se apagam: correção = nova movimentação compensatória (sem policy de update/delete).
--  * Escrita só pela função inventory_move (security definer): trava o lote (for update), confere o saldo e recusa saída maior que ele,
--    então duas retiradas ao mesmo tempo não deixam saldo negativo.
--  * Acesso: dono e dentista (mesma regra do app). Recepção e financeiro não leem nem escrevem.
--  * Acesso vencido (can_write falso): só leitura.

create table if not exists inventory_products (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  unit text not null check (char_length(btrim(unit)) between 1 and 20),
  min_stock integer not null default 0 check (min_stock >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists inventory_products_uq on inventory_products (clinic_id, lower(btrim(name)));

create table if not exists inventory_lots (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  product_id uuid not null references inventory_products(id) on delete cascade,
  code text not null check (char_length(btrim(code)) between 1 and 40),
  expires_on date,
  received_on date not null default current_date,
  created_at timestamptz not null default now()
);
create unique index if not exists inventory_lots_uq on inventory_lots (product_id, lower(btrim(code)));

create table if not exists inventory_movements (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  lot_id uuid not null references inventory_lots(id) on delete cascade,
  kind text not null check (kind in ('in', 'out', 'adjust')),
  qty integer not null check (qty <> 0 and abs(qty) <= 1000000),
  reason text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint inventory_kind_sign check ((kind = 'in' and qty > 0) or (kind = 'out' and qty < 0) or kind = 'adjust'),
  constraint inventory_adjust_reason check (kind <> 'adjust' or char_length(btrim(reason)) > 0)
);
create index if not exists inventory_movements_lot_idx on inventory_movements (lot_id);

alter table inventory_products enable row level security;
alter table inventory_lots enable row level security;
alter table inventory_movements enable row level security;

do $$
declare t text;
begin
  foreach t in array array['inventory_products', 'inventory_lots', 'inventory_movements'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_read') then
      execute format('create policy %I on %I for select using (is_member(clinic_id) and has_role(clinic_id, array[''owner'', ''dentist'']))', t || '_read', t);
    end if;
  end loop;
  -- produtos e lotes: cadastro direto; movimentações: SÓ pela função
  foreach t in array array['inventory_products', 'inventory_lots'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_insert') then
      execute format('create policy %I on %I for insert with check (can_write(clinic_id) and has_role(clinic_id, array[''owner'', ''dentist'']))', t || '_insert', t);
    end if;
  end loop;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'inventory_products' and policyname = 'inventory_products_update') then
    create policy inventory_products_update on inventory_products for update
      using (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist'])) with check (can_write(clinic_id) and has_role(clinic_id, array['owner', 'dentist']));
  end if;
end $$;

create or replace function inventory_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'inventory_lots' and not exists (select 1 from inventory_products p where p.id = new.product_id and p.clinic_id = new.clinic_id) then
    raise exception 'produto de outra clínica';
  end if;
  if tg_op = 'UPDATE' and new.clinic_id <> old.clinic_id then raise exception 'não é possível mudar a clínica'; end if;
  return new;
end $$;
create or replace trigger inventory_lots_guard before insert on inventory_lots for each row execute function inventory_guard();
create or replace trigger inventory_products_guard before update on inventory_products for each row execute function inventory_guard();

-- Única porta de escrita das movimentações.
create or replace function inventory_move(p_lot uuid, p_kind text, p_qty integer, p_reason text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_lot inventory_lots%rowtype;
  v_balance bigint;
  v_id uuid;
begin
  select * into v_lot from inventory_lots where id = p_lot for update;       -- trava o lote: serializa retiradas simultâneas
  if not found then raise exception 'lote não encontrado'; end if;
  if not (can_write(v_lot.clinic_id) and has_role(v_lot.clinic_id, array['owner', 'dentist'])) then raise exception 'sem permissão'; end if;
  select coalesce(sum(qty), 0) into v_balance from inventory_movements where lot_id = p_lot;
  if v_balance + p_qty < 0 then raise exception 'saldo insuficiente: o lote tem %', v_balance; end if;
  if p_kind = 'out' and v_lot.expires_on is not null and v_lot.expires_on < current_date then
    raise exception 'lote vencido: registre o descarte como ajuste';
  end if;
  insert into inventory_movements (clinic_id, lot_id, kind, qty, reason) values (v_lot.clinic_id, p_lot, p_kind, p_qty, coalesce(p_reason, ''))
    returning id into v_id;                                                    -- as constraints da tabela validam sinal e justificativa
  return v_id;
end $$;
revoke all on function inventory_move(uuid, text, integer, text) from public;
grant execute on function inventory_move(uuid, text, integer, text) to authenticated;
