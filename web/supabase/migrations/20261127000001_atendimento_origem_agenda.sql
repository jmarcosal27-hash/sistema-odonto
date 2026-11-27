-- Origem do atendimento avulso lançado pelo fechamento da agenda: agendamento + posição do procedimento nele.
-- Evita lançar duas vezes o mesmo procedimento do mesmo agendamento (o índice único recusa o segundo).
-- Sem esta migration o app segue funcionando: grava sem a origem e a tela checa por paciente/dia/nome.

alter table treatments add column if not exists appointment_id uuid references appointments(id) on delete set null;
alter table treatments add column if not exists appointment_proc_index integer check (appointment_proc_index is null or appointment_proc_index >= 0);

create unique index if not exists treatments_appointment_proc_uq
  on treatments (appointment_id, appointment_proc_index)
  where appointment_id is not null;

-- A FK sozinha não confere clínica nem paciente: o agendamento referenciado precisa ser da mesma clínica
-- e do mesmo paciente. Security definer para ler appointments sem depender da RLS.
create or replace function enforce_treatment_appointment_ref() returns trigger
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
drop trigger if exists treatments_appointment_ref on treatments;
create trigger treatments_appointment_ref before insert or update on treatments for each row execute function enforce_treatment_appointment_ref();
