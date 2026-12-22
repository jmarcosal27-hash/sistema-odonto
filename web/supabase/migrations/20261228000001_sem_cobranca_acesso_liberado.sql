-- Sem cobrança por enquanto. JÁ APLICADA em produção em 2026-12-22.
--  * Clínicas com acesso vencido ganham uma concessão "Cortesia" até 2028-12-31 (nada é apagado; para reverter, apague essas linhas: plan = 'Cortesia').
--  * create_clinic passa a dar 2 anos de "Cortesia" em vez de 14 dias de "Teste". Para voltar a cobrar: restaure o prazo curto e mude BILLING_ENABLED em web/lib/billing.ts.
insert into access_grants (clinic_id, plan, starts_at, expires_at)
select c.id, 'Cortesia', now(), timestamptz '2028-12-31 23:59:59+00'
from clinics c
where coalesce((select max(g.expires_at) from access_grants g where g.clinic_id = c.id), 'epoch'::timestamptz) < now();

create or replace function public.create_clinic(p_name text, p_professional_name text default null)
returns uuid
language plpgsql security definer set search_path to 'public' as $function$
declare c uuid;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if exists (select 1 from clinic_members where user_id = auth.uid() and status = 'active') then
    raise exception 'você já pertence a uma clínica';
  end if;
  insert into clinics (name) values (coalesce(nullif(trim(p_name), ''), 'Minha clínica')) returning id into c;
  insert into clinic_members (clinic_id, user_id, role, professional_name) values (c, auth.uid(), 'owner', p_professional_name);
  insert into access_grants (clinic_id, plan, expires_at) values (c, 'Cortesia', now() + interval '2 years');
  insert into message_templates (clinic_id, kind, body) values
    (c, 'confirmation', 'Olá, {nome}! Passando para confirmar seu horário em {data} às {hora}. Pode responder com SIM para confirmar? 😊'),
    (c, 'recall', 'Oi, {nome}! Já está na hora da sua revisão. Quer que eu reserve um horário para você nesta semana?');
  return c;
end $function$;
