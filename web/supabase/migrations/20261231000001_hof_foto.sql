-- HOF: foto do paciente no faceograma e região do rosto opcional. Idempotente.
-- hof_photo_id aponta para patient_files SEM foreign key de propósito: se a foto for excluída,
-- o id continua no item e a tela sabe que as marcações eram sobre uma foto que não existe mais.
alter table plan_items add column if not exists hof_photo_id uuid;

-- Item de HOF precisa de região OU marcação; item comum não carrega foto.
alter table plan_items drop constraint if exists plan_items_hof_consistency_check;
alter table plan_items add constraint plan_items_hof_consistency_check check (
  case when hof then cardinality(hof_regions) > 0 or hof_marks <> '[]'::jsonb
       else cardinality(hof_regions) = 0 and hof_marks = '[]'::jsonb and product_amount is null and hof_face is null and dentist_name is null and hof_photo_id is null end);

-- Mesma assinatura e validações da versão anterior; grava também hof_photo_id.
create or replace function create_budget(p_clinic uuid, p_patient uuid, p_kind text, p_validity integer,
  p_discount integer, p_methods text[], p_notes text, p_items jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_plan uuid; b uuid; subtotal integer; disc integer; it jsonb; pos integer := 0; is_hof boolean;
begin
  if not can_write(p_clinic) then raise exception 'sem permissão ou acesso vencido'; end if;
  if not can_see_patient(p_clinic, p_patient) then raise exception 'paciente não encontrado nesta clínica'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'orçamento sem itens'; end if;
  insert into treatment_plans (clinic_id, patient_id, dentist_id, kind, validity_days, discount_cents, payment_methods, notes, status)
    values (p_clinic, p_patient, auth.uid(), p_kind, p_validity, greatest(coalesce(p_discount, 0), 0), coalesce(p_methods, '{}'), p_notes, 'budgeted')
    returning id into v_plan;
  for it in select * from jsonb_array_elements(p_items) loop
    is_hof := coalesce((it->>'hof')::boolean, false);
    if is_hof and it->>'hof_photo_id' is not null and not exists (
      select 1 from patient_files f where f.id = (it->>'hof_photo_id')::uuid and f.clinic_id = p_clinic and f.patient_id = p_patient
    ) then raise exception 'a foto do faceograma não é deste paciente'; end if;
    insert into plan_items (clinic_id, plan_id, position, tooth_fdi, region, conditions, procedure_id, procedure_name, phase, price_cents, quantity,
      hof, hof_face, hof_regions, hof_marks, product_amount, product_unit, dentist_name, hof_photo_id)
    values (p_clinic, v_plan, pos, (it->>'tooth')::smallint, it->>'region',
      coalesce(array(select jsonb_array_elements_text(it->'conditions')), '{}'),
      it->>'procedure_id', it->>'procedure_name', it->>'phase', (it->>'price_cents')::integer, coalesce((it->>'quantity')::smallint, 1),
      is_hof,
      case when is_hof then coalesce(it->>'hof_face', 'female') end,
      case when is_hof then coalesce(array(select jsonb_array_elements_text(it->'hof_regions')), '{}') else '{}' end,
      case when is_hof then coalesce(it->'hof_marks', '[]'::jsonb) else '[]'::jsonb end,
      case when is_hof then (it->>'product_amount')::numeric end,
      case when is_hof then it->>'product_unit' end,
      case when is_hof then nullif(btrim(it->>'dentist_name'), '') end,
      case when is_hof then (it->>'hof_photo_id')::uuid end);
    pos := pos + 1;
  end loop;
  select coalesce(sum(coalesce(price_cents, 0) * quantity), 0) into subtotal from plan_items where plan_items.plan_id = v_plan;
  disc := least(greatest(coalesce(p_discount, 0), 0), subtotal);
  update treatment_plans set discount_cents = disc where id = v_plan;
  insert into budgets (clinic_id, plan_id, patient_id, subtotal_cents, discount_cents, total_cents)
    values (p_clinic, v_plan, p_patient, subtotal, disc, subtotal - disc)
    returning id into b;
  insert into patient_events (clinic_id, patient_id, kind, label) values
    (p_clinic, p_patient, 'plan_created', 'Plano de tratamento montado'),
    (p_clinic, p_patient, 'budget_presented', 'Orçamento apresentado');
  return b;
end $$;
