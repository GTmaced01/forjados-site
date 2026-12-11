-- Run as database owner. Fixtures and queued pg_net notifications are rolled back.
begin;
insert into public.inscritos (id,nome,cpf,telefone,email,categoria,equipe_areas_interesse,equipe_area_outros,equipe_experiencia_saude,equipe_experiencia_saude_detalhes)
values ('00000000-0000-4000-8000-000000000d01','TESTE EQUIPE','00000000021','000','equipe-details@example.invalid','equipe',
array['saude','cozinha','outros'],'Apoio musical',true,'Técnico em enfermagem');
do $$
declare rejected boolean;
begin
 if not exists(select 1 from public.inscritos where id='00000000-0000-4000-8000-000000000d01' and equipe_areas_interesse @> array['saude','cozinha'] and equipe_experiencia_saude is true) then
   raise exception 'Team fields must be preserved together';
 end if;
 rejected := false;
 begin
  update public.inscritos set categoria='participante' where id='00000000-0000-4000-8000-000000000d01';
 exception when check_violation then rejected := true; end;
 if not rejected then raise exception 'Participant must not retain team-only fields'; end if;
 rejected := false;
 begin
  update public.inscritos set equipe_areas_interesse=array['administrador'] where id='00000000-0000-4000-8000-000000000d01';
 exception when check_violation then rejected := true; end;
 if not rejected then raise exception 'Unknown team area must be refused'; end if;
 rejected := false;
 begin
  update public.inscritos set equipe_area_outros='' where id='00000000-0000-4000-8000-000000000d01';
 exception when check_violation then rejected := true; end;
 if not rejected then raise exception 'Other area must have a description'; end if;
 rejected := false;
 begin
  update public.inscritos set equipe_experiencia_saude_detalhes=null where id='00000000-0000-4000-8000-000000000d01';
 exception when check_violation then rejected := true; end;
 if not rejected then raise exception 'Declared health experience must have details'; end if;
 update public.inscritos set equipe_areas_interesse=null,equipe_area_outros=null,equipe_experiencia_saude=null,equipe_experiencia_saude_detalhes=null where id='00000000-0000-4000-8000-000000000d01';
end;
$$;
rollback;
select 'passed_and_rolled_back' as team_details_test,
 (select count(*) from public.inscritos where id='00000000-0000-4000-8000-000000000d01') as remaining_fixtures;
