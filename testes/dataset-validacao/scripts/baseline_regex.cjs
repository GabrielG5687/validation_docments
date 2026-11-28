'use strict';

/*
 * Baseline isolado de regex para o ValiDoc backend 1.2.2.
 *
 * Este script NAO modifica o workspace de origem. Ele le o worktree destacado
 * em fff9466 e reutiliza os modulos TypeScript originais. A unica logica
 * reproduzida fora dos modulos e a montagem dos dados do template e a decisao
 * documental, copiadas de documentService.processarDocumento.
 *
 * A camada de IA e desativada antes de importar os servicos. Chamadas de rede
 * sao bloqueadas e contadas; a execucao aborta se qualquer tentativa ocorrer.
 */

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

const COMMIT = 'fff94667ee4f60ad41ee9c7153eac7802547079f';
const WORKTREE = path.resolve(process.env.VALIDOC_BASELINE_WORKTREE || path.join(__dirname, '..', '..', '..'));
const DATASET = path.resolve(process.env.VALIDOC_BASELINE_DATASET || path.join(WORKTREE, 'testes', 'dataset-validacao'));
const BACKEND = path.resolve(process.env.VALIDOC_BASELINE_BACKEND || path.join(WORKTREE, 'backend'));
const OUT_DIR = path.resolve(process.env.VALIDOC_BASELINE_OUT || path.join(DATASET, 'resultados', 'baseline_regex_fff9466'));

// Desativa IA e bloqueia qualquer acesso de rede, inclusive acidental.
for (const key of Object.keys(process.env)) {
  if (key.toUpperCase().startsWith('GROQ_')) delete process.env[key];
}
process.env.GROQ_API_KEY = '';

let blockedNetworkAttempts = 0;
function blockedNetwork(kind) {
  blockedNetworkAttempts += 1;
  throw new Error(`Rede bloqueada no baseline regex: ${kind}`);
}
globalThis.fetch = async () => blockedNetwork('fetch');
for (const [mod, kind] of [[http, 'http'], [https, 'https']]) {
  mod.request = () => blockedNetwork(`${kind}.request`);
  mod.get = () => blockedNetwork(`${kind}.get`);
}

// Captura avisos antes de importar pdf-parse/pdf.js, que pode reter a funcao
// console.warn no momento da inicializacao.
const avisosWarn = [];
console.warn = (...args) => { avisosWarn.push(args.map((item) => String(item)).join(' ')); };

const { extrairPaginas } = require(path.join(BACKEND, 'src', 'services', 'pdfService.ts'));
const { extrairCamadas } = require(path.join(BACKEND, 'src', 'services', 'extracaoCamposService.ts'));
const { diagnosticarTexto } = require(path.join(BACKEND, 'src', 'services', 'extracao', 'evidenciaService.ts'));
const { resolverCandidatos } = require(path.join(BACKEND, 'src', 'services', 'extracao', 'resolverCandidatos.ts'));
const { normalizarPorChave } = require(path.join(BACKEND, 'src', 'services', 'extracao', 'normalizadores.ts'));
const { aplicarRegra } = require(path.join(BACKEND, 'src', 'services', 'validationService.ts'));
const { parseEstrutura, flattenCampos } = require(path.join(BACKEND, 'src', 'utils', 'estrutura.ts'));

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function roundMs(start) {
  return Number(((performance.now() - start) / 1000).toFixed(3));
}

function isoNow() {
  return new Date().toISOString();
}

function decisaoDocumental(regras, resultados) {
  const obrigatorias = regras
    .map((regra, index) => ({ regra, resultado: resultados[index] }))
    .filter((item) => item.regra.obrigatoria);
  const naoConformes = obrigatorias.filter((item) => item.resultado.status === 'nao_conforme');
  const pendencias = obrigatorias.filter((item) =>
    item.resultado.status === 'nao_encontrado'
    || item.resultado.status === 'extracao_conflitante'
    || item.resultado.status === 'nao_verificavel'
  );
  if (naoConformes.length > 0) {
    return { resultado: 'reprovado', status: 'reprovado_automatico' };
  }
  if (pendencias.length > 0) {
    return { resultado: 'inconclusivo', status: 'aguardando_revisao' };
  }
  return { resultado: 'aprovado', status: 'aguardando_revisao' };
}

function templateConfig(template) {
  const estrutura = parseEstrutura(template.estrutura);
  const rotulos = {};
  const campos = new Set();
  for (const campo of flattenCampos(estrutura)) {
    campos.add(campo.identificador);
    if (campo.nome) rotulos[campo.identificador] = campo.nome;
  }
  for (const regra of template.regras) {
    const params = regra.parametros && typeof regra.parametros === 'object' ? regra.parametros : {};
    if (typeof params.campo === 'string') campos.add(params.campo);
    if (typeof params.campo_resultado === 'string') campos.add(params.campo_resultado);
  }
  const regras = template.regras.map((regra, index) => ({
    ...regra,
    id: regra.codigo,
    ordem: index,
    ativo: true,
  }));
  return { campos: [...campos], rotulos, regras };
}

async function processarBaseline(doc, config, template, avisos) {
  const inicioDoc = performance.now();
  const file = path.join(DATASET, doc.arquivo);
  const buffer = await fsp.readFile(file);
  const paginas = await extrairPaginas(buffer);
  const diagnostico = diagnosticarTexto(paginas);

  // Chama a funcao original. Sem GROQ_API_KEY, chamarIaComRetry retorna
  // imediatamente com iaStatus=nao_configurada e ia={}; nao ha fetch.
  const extraido = await extrairCamadas({
    paginas,
    chaves: config.campos,
    rotulos: config.rotulos,
    regras: config.regras.map((regra) => ({
      nome: regra.nome,
      tipo: regra.tipo,
      parametros: regra.parametros,
    })),
    documentoId: `regex-local:${path.basename(doc.arquivo)}`,
    descricaoTemplate: template.descricao || undefined,
  });
  const resolvido = resolverCandidatos({
    chaves: config.campos,
    paginas,
    regex: extraido.regex,
    ia: extraido.ia,
    diagnostico,
    iaStatus: extraido.iaStatus,
  });

  const camposParaRegras = {};
  for (const [key, value] of Object.entries(resolvido.confirmados)) {
    if (key.startsWith('_')) continue;
    if (typeof value === 'string') camposParaRegras[key] = value;
  }
  const fontes = {};
  for (const campo of resolvido.extracao.campos) {
    fontes[campo.chave] = {
      status: campo.status,
      temValor: Boolean(campo.valorBruto && campo.valorBruto.trim()),
    };
  }

  const resultados = config.regras.map((regra) => aplicarRegra(regra, camposParaRegras, fontes));
  const decisao = decisaoDocumental(config.regras, resultados);
  const regrasSaida = {};
  config.regras.forEach((regra, index) => {
    const resultado = resultados[index];
    regrasSaida[regra.codigo] = {
      status: resultado.status,
      valor: resultado.valorEncontrado,
      criterio: resultado.criterio,
    };
  });
  const extracaoResumo = {};
  for (const campo of resolvido.extracao.campos) {
    extracaoResumo[campo.chave] = {
      status: campo.status,
      origem: campo.origem,
      bruto: campo.valorBruto,
    };
  }

  return {
    http_upload: 200,
    reenviado: false,
    segundos: roundMs(inicioDoc),
    status_documento: decisao.status,
    resultado_validacao: decisao.resultado,
    regras: regrasSaida,
    valores: { ...resolvido.confirmados },
    extracao: extracaoResumo,
    extracao_detalhada: resolvido.extracao,
    regex_bruto: extraido.regex,
    ia_status: extraido.iaStatus,
    diagnostico_texto: diagnostico,
    paginas: paginas.length,
    aviso_ia_sem_configuracao: extraido.iaStatus === 'nao_configurada',
  };
}

function oraculoTypeScript(doc, config) {
  // Simula extracao perfeita no upload: normalizador aplicado aos valores do
  // gabarito; datas invalidas/ambiguas ficam sem valor confirmado, com fonte
  // pendente, exatamente como resolverCandidatos + documentService.
  const dados = {};
  const fontes = {};
  for (const [chave, valor] of Object.entries(doc.esperado)) {
    const bruto = typeof valor === 'string' ? valor : String(valor ?? '');
    if (!bruto.trim()) continue;
    const normalizado = normalizarPorChave(chave, bruto);
    if (normalizado.ok) {
      dados[chave] = normalizado.canonico;
      fontes[chave] = { status: 'validado', temValor: true };
    } else {
      fontes[chave] = {
        status: normalizado.motivo === 'ambiguo' ? 'ambiguo' : 'sem_evidencia',
        temValor: true,
      };
    }
  }
  const resultados = config.regras.map((regra) => aplicarRegra(regra, dados, fontes));
  const statusPorCodigo = {};
  config.regras.forEach((regra, index) => { statusPorCodigo[regra.codigo] = resultados[index].status; });
  return {
    regras: statusPorCodigo,
    decisao: decisaoDocumental(config.regras, resultados).resultado,
  };
}

async function main() {
  await fsp.mkdir(OUT_DIR, { recursive: true });
  const inicio = isoNow();
  const inicioExec = performance.now();

  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: WORKTREE, encoding: 'utf8' }).trim();
  if (head !== COMMIT) throw new Error(`Worktree inesperado: ${head}`);
  const trackedStatus = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], {
    cwd: WORKTREE,
    encoding: 'utf8',
  }).trim();
  if (trackedStatus) throw new Error(`Worktree com alteracoes rastreadas: ${trackedStatus}`);

  const gabarito = readJson(path.join(DATASET, 'gabarito', 'gabarito.json'));
  const templates = {
    'Plano de Curso - SIGAA (testes)': readJson(path.join(DATASET, 'templates', 'template_plano_de_curso.json')),
    'Diário de Turma - SIGAA (testes)': readJson(path.join(DATASET, 'templates', 'template_diario_de_turma.json')),
  };
  const configs = {};
  for (const [nome, template] of Object.entries(templates)) configs[nome] = templateConfig(template);

  const docs = gabarito.documentos.filter((doc) => doc.categoria !== 'robustez');
  const robustez = gabarito.documentos.filter((doc) => doc.categoria === 'robustez');
  if (docs.length !== 50) throw new Error(`Esperados 50 documentos de metrica; encontrados ${docs.length}`);
  if (robustez.length !== 4) throw new Error(`Esperados 4 arquivos de robustez; encontrados ${robustez.length}`);
  if (docs.reduce((total, doc) => total + Object.keys(doc.esperado).length, 0) !== 850) {
    throw new Error('Gabarito nao totaliza 850 campos');
  }
  for (const [nome, config] of Object.entries(configs)) {
    if (config.regras.length !== 15) throw new Error(`Template ${nome} nao tem 15 regras`);
  }

  // Avisos do parser e da IA nao configurada foram capturados antes dos imports.
  const avisos = avisosWarn;
  const documentos = {};
  const oraculoTs = {};
  for (let index = 0; index < docs.length; index += 1) {
    const doc = docs[index];
    const template = templates[doc.template];
    const config = configs[doc.template];
    documentos[doc.arquivo] = await processarBaseline(doc, config, template, avisos);
    oraculoTs[doc.arquivo] = oraculoTypeScript(doc, config);
    process.stdout.write(`[${String(index + 1).padStart(2, '0')}/50] ${path.basename(doc.arquivo)} => ${documentos[doc.arquivo].resultado_validacao}; campos=${Object.keys(documentos[doc.arquivo].valores).length}; regras=${Object.keys(documentos[doc.arquivo].regras).length}\n`);
  }

  if (blockedNetworkAttempts !== 0) {
    throw new Error(`Houve ${blockedNetworkAttempts} tentativa(s) de rede bloqueada(s)`);
  }

  const totalRegras = Object.values(documentos).reduce((total, reg) => total + Object.keys(reg.regras).length, 0);
  if (totalRegras !== 750) throw new Error(`Esperadas 750 regras; encontradas ${totalRegras}`);

  const pdfParsePackage = require(path.join(BACKEND, 'node_modules', 'pdf-parse', 'package.json'));
  const backendPackage = readJson(path.join(BACKEND, 'package.json'));
  const modulos = [
    'backend/src/services/pdfService.ts',
    'backend/src/services/extracaoCamposService.ts',
    'backend/src/services/extracao/evidenciaService.ts',
    'backend/src/services/extracao/normalizadores.ts',
    'backend/src/services/extracao/resolverCandidatos.ts',
    'backend/src/services/validationService.ts',
    'backend/src/services/documentService.ts',
    'backend/src/utils/estrutura.ts',
    'testes/dataset-validacao/scripts/oraculo.py',
    'testes/dataset-validacao/scripts/calcular_metricas.py',
  ].map((relative) => {
    const bytes = fs.readFileSync(path.join(WORKTREE, relative));
    const gitBytes = execFileSync('git', ['show', `${COMMIT}:${relative}`], { cwd: WORKTREE });
    const gitBlobCommit = execFileSync('git', ['rev-parse', `${COMMIT}:${relative}`], {
      cwd: WORKTREE,
      encoding: 'utf8',
    }).trim();
    const gitBlobWorktree = execFileSync('git', ['hash-object', relative], {
      cwd: WORKTREE,
      encoding: 'utf8',
    }).trim();
    return {
      arquivo: relative,
      sha256_worktree: sha256(bytes),
      sha256_git_show: sha256(gitBytes),
      git_blob_commit: gitBlobCommit,
      git_blob_worktree_normalizado: gitBlobWorktree,
      identico_ao_commit: gitBlobCommit === gitBlobWorktree,
      observacao: gitBlobCommit === gitBlobWorktree && !bytes.equals(gitBytes)
        ? 'Conteudo identico; SHA-256 dos bytes difere apenas por CRLF/LF do checkout.'
        : undefined,
    };
  });
  if (modulos.some((modulo) => !modulo.identico_ao_commit)) {
    throw new Error('Modulo divergente do commit fff9466');
  }

  const fim = isoNow();
  const avisosIa = avisos.filter((aviso) => aviso.includes('[Extracao] IA falhou')).length;
  const execucao = {
    modo: 'upload',
    api: 'local://regex-backend-1.2.2@fff9466',
    repeticao: '1',
    inicio,
    fim,
    templates: Object.fromEntries(Object.keys(templates).map((nome, index) => [nome, `template-local-${index + 1}@fff9466`])),
    documentos,
    metadado: {
      baseline: 'regex isolada, sem Groq/LLM, sem banco/MinIO e sem Docker',
      commit: COMMIT,
      backend_versao: backendPackage.version,
      node: process.version,
      pdf_parse_versao: pdfParsePackage.version,
      documentos_metricos: docs.length,
      arquivos_robustez_fora_do_escopo: robustez.map((doc) => doc.arquivo),
      regras_avaliadas: totalRegras,
      campos_avaliados_pelo_gabarito: 850,
      tentativas_rede_bloqueadas: blockedNetworkAttempts,
      ia_status: 'nao_configurada',
      avisos_ia_sem_configuracao: avisosIa,
      duracao_total_segundos: roundMs(inicioExec),
      worktree: WORKTREE,
      origem_node_modules: path.join(BACKEND, 'node_modules'),
      modulos,
    },
  };

  const execucaoFile = path.join(OUT_DIR, 'execucao_upload_regex_fff9466.json');
  await fsp.writeFile(execucaoFile, JSON.stringify(execucao, null, 2), 'utf8');
  await fsp.writeFile(path.join(OUT_DIR, 'oraculo_ts_upload_fff9466.json'), JSON.stringify({
    commit: COMMIT,
    modo: 'upload',
    documentos: oraculoTs,
  }, null, 2), 'utf8');

  const statusCounts = {};
  const decisaoCounts = {};
  let camposConfirmados = 0;
  let evidencias = 0;
  let paginas = 0;
  for (const reg of Object.values(documentos)) {
    camposConfirmados += Object.keys(reg.valores).length;
    evidencias += reg.extracao_detalhada.campos.filter((campo) => campo.evidencia).length;
    paginas += reg.paginas;
    decisaoCounts[reg.resultado_validacao] = (decisaoCounts[reg.resultado_validacao] || 0) + 1;
    for (const rule of Object.values(reg.regras)) {
      statusCounts[rule.status] = (statusCounts[rule.status] || 0) + 1;
    }
  }
  const resumo = {
    arquivo_execucao: execucaoFile,
    documentos: docs.length,
    regras: totalRegras,
    campos_gabarito: 850,
    campos_confirmados: camposConfirmados,
    evidencias_geradas: evidencias,
    paginas_processadas: paginas,
    status_regras: statusCounts,
    decisoes: decisaoCounts,
    tentativas_rede_bloqueadas: blockedNetworkAttempts,
    avisos_ia_sem_configuracao: avisosIa,
    duracao_total_segundos: roundMs(inicioExec),
  };
  await fsp.writeFile(path.join(OUT_DIR, 'resumo_execucao.json'), JSON.stringify(resumo, null, 2), 'utf8');
  process.stdout.write(`\n${JSON.stringify(resumo, null, 2)}\n`);
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
