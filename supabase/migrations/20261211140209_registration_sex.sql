-- Do not infer sex for registrations collected before this question existed.
ALTER TABLE public.inscritos ADD COLUMN sexo text;
ALTER TABLE public.inscritos ADD CONSTRAINT inscritos_sexo_check
  CHECK (sexo IN ('homem', 'mulher', 'prefiro_nao_responder'));
COMMENT ON COLUMN public.inscritos.sexo IS 'Resposta declarada na inscrição; NULL nos cadastros anteriores à pergunta.';
