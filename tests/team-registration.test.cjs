const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const assert = require('node:assert/strict'), { test } = require('node:test');
function load(file) {
  const filename = path.resolve(__dirname, '..', file);
  const loadedModule = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(js, { module: loadedModule, exports: loadedModule.exports, require: name => load(path.relative(path.resolve(__dirname, '..'), path.resolve(path.dirname(filename), name + '.ts'))) });
  return loadedModule.exports;
}
const { teamInterestsText, teamHealthText, matchesTeamFilters, matchesTeamSearch } = load('app/lib/team-registration.ts');
const a = { categoria: 'equipe', equipe_areas_interesse: ['cozinha', 'saude', 'outros'], equipe_area_outros: 'Apoio musical', equipe_experiencia_saude: true, equipe_experiencia_saude_detalhes: 'Técnica em enfermagem, plantonista' };
const b = { categoria: 'equipe', equipe_areas_interesse: ['logistica'], equipe_experiencia_saude: false };
const legacy = { categoria: 'equipe', equipe_areas_interesse: null, equipe_experiencia_saude: null };
const participant = { ...a, categoria: 'participante' };
test('admin mostra nomes legíveis e descrição de Outros, sem indicar função confirmada', () => {
  assert.equal(teamInterestsText(a), 'Cozinha; Saúde; Outros: Apoio musical');
  assert.equal(teamHealthText(a), 'Sim');
  assert.equal(teamHealthText(b), 'Não');
});
test('equipe antiga aparece como Não informado, inclusive no filtro de saúde', () => {
  assert.equal(teamInterestsText(legacy), 'Não informado');
  assert.equal(teamHealthText(legacy), 'Não informado');
  assert.equal(matchesTeamFilters(legacy, '', 'nao_informado'), true);
  assert.equal(matchesTeamFilters(legacy, '', 'nao'), false);
});
test('área e experiência em saúde combinam filtros sem perder seleções múltiplas', () => {
  assert.equal(matchesTeamFilters(a, 'cozinha', 'sim'), true);
  assert.equal(matchesTeamFilters(a, 'saude', ''), true);
  assert.equal(matchesTeamFilters(a, 'logistica', ''), false);
  assert.equal(matchesTeamFilters(a, 'cozinha', 'nao'), false);
  assert.equal(matchesTeamFilters(b, 'logistica', 'nao'), true);
});
test('campos exclusivos da equipe não exibem dados nem qualificam participante nos filtros', () => {
  assert.equal(teamInterestsText(participant), '');
  assert.equal(teamHealthText(participant), '');
  assert.equal(matchesTeamFilters(participant, '', ''), true);
  assert.equal(matchesTeamFilters(participant, 'saude', 'sim'), false);
  assert.equal(matchesTeamSearch(participant, 'enfermagem'), false);
});
test('busca localiza áreas, Outros e formação com ou sem acentos', () => {
  for (const query of ['cozinha', 'saude', 'saúde', 'apoio musical', 'tecnica', 'enfermagem', 'plantonista']) assert.equal(matchesTeamSearch(a, query), true, query);
  assert.equal(matchesTeamSearch(a, 'engenharia'), false);
});
