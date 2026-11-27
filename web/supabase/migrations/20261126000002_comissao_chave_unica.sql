-- Regras de comissão: a chave do procedimento passa a ser única sem diferenciar maiúsculas nem espaços nas pontas
-- (o app também ignora acento ao comparar). Antes, "Canal" e "canal" viravam duas regras do mesmo dentista.

-- 1) Duplicatas existentes: fica a mais recente de cada grupo.
delete from commission_rules a
using commission_rules b
where a.clinic_id = b.clinic_id
  and a.professional_id = b.professional_id
  and lower(btrim(a.procedure_key)) = lower(btrim(b.procedure_key))
  and (a.created_at, a.id) < (b.created_at, b.id);

-- 2) Índice único pela chave normalizada.
create unique index if not exists commission_rules_chave_norm_uq
  on commission_rules (clinic_id, professional_id, lower(btrim(procedure_key)));
