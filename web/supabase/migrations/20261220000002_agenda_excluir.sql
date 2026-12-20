-- Excluir agendamento (T1). NÃO aplicada automaticamente: revisar e aplicar com `supabase db push`.
--
-- 1) Só dono e recepção excluem agendamento (antes: qualquer membro que escreve, inclusive dentista e financeiro).
-- 2) O evento "Compromisso marcado" do paciente passa a apontar para o agendamento; ao excluir, o evento sai junto
--    da linha do tempo (a FK com cascade não passa pela RLS, então patient_events segue sem delete direto).
-- 3) Lançamentos financeiros (treatments) NÃO são apagados: treatments.appointment_id já é `on delete set null`
--    (migration 20261127000001), então só perdem o vínculo com o agendamento.
-- Sem esta migration o app segue funcionando: o app já barra dentista/financeiro, e os eventos novos são gravados
-- sem o vínculo (ficam na linha do tempo depois da exclusão).

alter table patient_events add column if not exists appointment_id uuid references appointments(id) on delete cascade;
-- A FK sozinha não confere clínica nem paciente: o agendamento referenciado precisa ser da mesma clínica
-- e do mesmo paciente do evento (mesmo padrão de 20261127000001). Security definer para ler appointments sem depender da RLS.
create or replace function enforce_patient_event_appointment_ref() returns trigger
language plpgsql security definer set search_path = public as $$
declare a_clinic uuid; a_patient uuid;
begin
  if new.appointment_id is not null then
    select clinic_id, patient_id into a_clinic, a_patient from appointments where id = new.appointment_id;
    if a_clinic is distinct from new.clinic_id or a_patient is distinct from new.patient_id then
      raise exception 'agendamento de outra clínica ou paciente';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists patient_events_appointment_ref on patient_events;
create trigger patient_events_appointment_ref before insert or update on patient_events for each row execute function enforce_patient_event_appointment_ref();

create index if not exists patient_events_appointment_idx on patient_events (appointment_id) where appointment_id is not null;

drop policy if exists appointments_delete on appointments;
create policy appointments_delete on appointments for delete
  using (can_write(clinic_id) and has_role(clinic_id, array['owner','receptionist'])
         and (patient_id is null or can_see_patient(clinic_id, patient_id)));
