-- Preserve NULL for existing registrations: these questions were not asked before.
alter table public.inscritos
  add column equipe_areas_interesse text[],
  add column equipe_area_outros text,
  add column equipe_experiencia_saude boolean,
  add column equipe_experiencia_saude_detalhes text;

alter table public.inscritos add constraint inscritos_equipe_fields_scope check (
  categoria = 'equipe' or (equipe_areas_interesse is null and equipe_area_outros is null
    and equipe_experiencia_saude is null and equipe_experiencia_saude_detalhes is null)
);
alter table public.inscritos add constraint inscritos_equipe_areas check (
  equipe_areas_interesse is null or (
    equipe_areas_interesse <@ array['logistica','cozinha','intercessao','midia','saude','encenacao','criancas','recepcao','guia','infiltrado','inimigo','invisivel','espirito_santo','outros' ]::text[]
    and array_position(equipe_areas_interesse, null) is null
    and cardinality(equipe_areas_interesse) <= 14
  )
);
alter table public.inscritos add constraint inscritos_equipe_outros check (
  (coalesce(equipe_areas_interesse @> array['outros']::text[], false)
    and equipe_area_outros is not null and length(btrim(equipe_area_outros)) between 1 and 240)
  or (not coalesce(equipe_areas_interesse @> array['outros']::text[], false) and equipe_area_outros is null)
);
alter table public.inscritos add constraint inscritos_equipe_saude check (
  (equipe_experiencia_saude is true and equipe_experiencia_saude_detalhes is not null
    and length(btrim(equipe_experiencia_saude_detalhes)) between 1 and 1000)
  or (equipe_experiencia_saude is distinct from true and equipe_experiencia_saude_detalhes is null)
);
comment on column public.inscritos.equipe_areas_interesse is 'Preferências declaradas; não confirmam função ou área de atuação.';
comment on column public.inscritos.equipe_experiencia_saude is 'Experiência ou formação em saúde autodeclarada pela equipe; NULL em inscrições anteriores.';
