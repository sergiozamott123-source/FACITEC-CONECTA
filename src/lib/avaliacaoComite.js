// Painel da Secretaria para a avaliação dos estandes pelo Comitê Avaliador
// (encerramento do PIBIC Jr — edital 01/2026, itens 18.5.1 e 18.5.2).
// O banco (tabelas, RLS) é a fonte da verdade; aqui ficam a leitura dos dados,
// o cálculo da classificação e as ações da Secretaria. Textos dos critérios e
// formatação vêm de avaliacaoExposicao.js (mesmos rótulos das telas do Comitê).

import { supabase } from '@/lib/supabase'
import { CRITERIOS, numeroEstande, ehFalhaDeRede } from '@/lib/avaliacaoExposicao'

export const CHAVES_CRITERIOS = CRITERIOS.map(c => c.chave)

// Data do encerramento por edição (a tabela edicao não guarda essa data).
export const DATA_ENCERRAMENTO = {
  '9321a3d8-e4b6-499c-91ef-4ac934009cfd': '09/12/2026',
}

export const SITUACAO_AVALIACAO = {
  fechada: { texto: 'Fechada', classe: 'dv-selo--neutro', detalhe: 'O Comitê ainda não pode preencher as fichas.' },
  aberta: { texto: 'Em andamento', classe: 'dv-selo--info', detalhe: 'O Comitê está preenchendo as fichas.' },
  encerrada: { texto: 'Encerrada', classe: 'dv-selo--sucesso', detalhe: 'As fichas não podem mais ser alteradas.' },
}

// Mudanças de situação feitas pelo cabeçalho do painel.
export const MUDANCAS_SITUACAO = {
  abrir: {
    de: 'fechada', para: 'aberta', botao: 'Abrir avaliação', titulo: 'Abrir a avaliação?',
    texto: 'Os membros do Comitê passam a poder preencher e enviar as fichas dos estandes.',
    ocorrencia: 'Avaliação aberta pela Secretaria',
  },
  encerrar: {
    de: 'aberta', para: 'encerrada', botao: 'Encerrar avaliação', titulo: 'Encerrar a avaliação?',
    texto: 'Ninguém do Comitê poderá mais preencher ou enviar fichas. Fichas ainda em rascunho não entram na classificação.',
    ocorrencia: 'Avaliação encerrada pela Secretaria',
  },
  reabrir: {
    de: 'encerrada', para: 'aberta', botao: 'Reabrir avaliação', titulo: 'Reabrir a avaliação?',
    texto: 'O Comitê volta a poder preencher e enviar as fichas que ainda não foram enviadas.',
    ocorrencia: 'Avaliação reaberta pela Secretaria',
  },
  fechar: {
    de: 'encerrada', para: 'fechada', botao: 'Voltar para "fechada"', titulo: 'Voltar a avaliação para "fechada"?',
    texto: 'Use só depois do ensaio, para poder limpar a avaliação. O Comitê não poderá preencher fichas até a avaliação ser aberta de novo.',
    ocorrencia: 'Avaliação voltou para "fechada" pela Secretaria',
  },
}

// Erro com mensagem já pronta para a tela (regra do painel, não do banco).
export class ErroPainel extends Error {}

export function mensagemErro(erro, acao = 'concluir esta ação') {
  if (erro instanceof ErroPainel) return erro.message
  if (ehFalhaDeRede(erro)) return 'Sem conexão com a internet. Confira a rede e tente de novo.'
  if (erro?.code === '42501') return `Seu acesso não permite ${acao}. Entre de novo como Secretaria Executiva.`
  if (erro?.code === 'PGRST301' || erro?.code === 'PGRST303') return 'Sua sessão expirou. Entre de novo para continuar.'
  return `Não foi possível ${acao} agora. Tente de novo em instantes.`
}

// ---------------------------------------------------------------- leitura

export async function carregarPainel(edicaoId) {
  const [rEdicao, rCadeiras, rProjetos, rFichas, rOcorrencias] = await Promise.all([
    supabase.from('edicao').select('id, ano_referencia, numero_edital, avaliacao_exposicao_status').eq('id', edicaoId).maybeSingle(),
    supabase.from('comite_cadeira').select('*').eq('edicao_id', edicaoId).order('ordem'),
    supabase
      .from('projeto')
      .select('id, titulo, codigo_inscricao, instituicao, orientador:orientador_id(nome_completo)')
      .eq('edicao_id', edicaoId)
      .eq('status', 'selecionado')
      .order('codigo_inscricao'),
    supabase
      .from('avaliacao_exposicao')
      .select('id, projeto_id, cadeira_id, preenchido_por, operador_nome, nota_a, nota_b, nota_c, nota_d, nota_e, total, observacao, status, enviado_em, updated_at')
      .eq('edicao_id', edicaoId),
    supabase.from('avaliacao_exposicao_ocorrencia').select('*').eq('edicao_id', edicaoId).order('created_at'),
  ])
  const erro = rEdicao.error || rCadeiras.error || rProjetos.error || rFichas.error || rOcorrencias.error
  if (erro) throw erro

  const estandes = (rProjetos.data ?? []).map((p, i) => ({
    id: p.id,
    numero: numeroEstande(p.codigo_inscricao, i),
    codigo: p.codigo_inscricao,
    titulo: p.titulo,
    escola: p.instituicao,
    orientador: p.orientador?.nome_completo ?? '—',
  }))

  return {
    edicao: rEdicao.data,
    cadeiras: rCadeiras.data ?? [],
    estandes,
    fichas: (rFichas.data ?? []).map(f => ({
      ...f,
      ...Object.fromEntries(CHAVES_CRITERIOS.map(k => [k, f[k] === null ? null : Number(f[k])])),
      total: Number(f.total ?? 0),
    })),
    ocorrencias: rOcorrencias.data ?? [],
  }
}

// ---------------------------------------------------------- classificação

const media = (valores) => valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null
// Compara médias sem cair em erro de arredondamento do ponto flutuante.
const arred = (v) => Math.round((v ?? 0) * 10000) / 10000

function compararDesempate(a, b) {
  if (arred(b.media) !== arred(a.media)) return arred(b.media) - arred(a.media)
  for (const k of CHAVES_CRITERIOS) {
    if (arred(b.mediaCriterio[k]) !== arred(a.mediaCriterio[k])) return arred(b.mediaCriterio[k]) - arred(a.mediaCriterio[k])
  }
  return 0
}

export const PREMIACAO = {
  1: { texto: 'Selo ouro', tipo: 'ouro' },
  2: { texto: 'Selo prata', tipo: 'prata' },
  3: { texto: 'Selo bronze', tipo: 'bronze' },
}

/**
 * Classificação dos estandes (item 18.5.2 do edital):
 * - média dos totais das fichas ENVIADAS;
 * - só tem posição o estande com as fichas de todas as cadeiras enviadas;
 * - desempate: maior média do critério a, depois b, c, d, e;
 * - persistindo o empate, as linhas ficam com a mesma posição e o selo de
 *   empate (decisão do Presidente do CMCT).
 */
export function calcularClassificacao({ estandes, cadeiras, fichas }) {
  const totalCadeiras = cadeiras.length || 3
  const linhas = estandes.map(est => {
    const fichasEstande = cadeiras
      .map(c => ({ cadeira: c, ficha: fichas.find(f => f.projeto_id === est.id && f.cadeira_id === c.id) ?? null }))
    const enviadas = fichasEstande.filter(x => x.ficha?.status === 'enviada').map(x => x.ficha)
    return {
      estande: est,
      fichasEstande,
      enviadas: enviadas.length,
      completo: enviadas.length >= totalCadeiras,
      media: media(enviadas.map(f => f.total)),
      mediaCriterio: Object.fromEntries(CHAVES_CRITERIOS.map(k => [k, media(enviadas.map(f => f[k]))])),
      posicao: null,
      empate: false,
      premiacao: null,
    }
  })

  const completos = linhas.filter(l => l.completo).sort(compararDesempate)
  completos.forEach((l, i) => {
    const anterior = completos[i - 1]
    if (anterior && compararDesempate(anterior, l) === 0) {
      l.posicao = anterior.posicao
      l.empate = true
      anterior.empate = true
    } else {
      l.posicao = i + 1
    }
  })
  completos.forEach(l => {
    l.premiacao = PREMIACAO[l.posicao] ?? { texto: 'Troféu', tipo: 'trofeu' }
  })

  const incompletos = linhas.filter(l => !l.completo).sort((a, b) => a.estande.numero - b.estande.numero)
  incompletos.forEach(l => { l.premiacao = { texto: 'Aguardando fichas', tipo: 'aguardando' } })

  return [...completos, ...incompletos]
}

export function resumoAvaliacao({ estandes, cadeiras, fichas }) {
  const enviadas = fichas.filter(f => f.status === 'enviada')
  const esperadas = estandes.length * cadeiras.length
  const completos = estandes.filter(e => cadeiras.every(c => enviadas.some(f => f.projeto_id === e.id && f.cadeira_id === c.id))).length
  return {
    enviadas: enviadas.length,
    esperadas,
    completos,
    totalEstandes: estandes.length,
    suplenciasAtivas: cadeiras.filter(c => c.suplente_ativo).length,
    todasEnviadas: esperadas > 0 && enviadas.length >= esperadas,
  }
}

export function enviadasDaCadeira(fichas, cadeiraId) {
  return fichas.filter(f => f.cadeira_id === cadeiraId && f.status === 'enviada').length
}

// Nomes de quem usou o acesso de suplência numa cadeira (vêm das fichas, que
// guardam o operador mesmo depois que a suplência é desativada).
export function operadoresSuplentes(fichas, cadeira) {
  const nomes = fichas
    .filter(f => f.cadeira_id === cadeira.id && f.preenchido_por !== cadeira.titular_user_id && f.operador_nome)
    .map(f => f.operador_nome.trim())
  if (cadeira.suplente_ativo && cadeira.operador_nome) nomes.push(cadeira.operador_nome.trim())
  return [...new Set(nomes)]
}

export function rotuloCadeira(cadeira) {
  return cadeira ? `Cadeira ${cadeira.ordem}` : 'Geral'
}

// ------------------------------------------------------------------ ações

async function usuarioAtualId() {
  const { data } = await supabase.auth.getUser()
  return data?.user?.id ?? null
}

async function registrarOcorrencia({ edicaoId, cadeiraId = null, tipo, descricao }) {
  const { error } = await supabase.from('avaliacao_exposicao_ocorrencia').insert({
    edicao_id: edicaoId,
    cadeira_id: cadeiraId,
    tipo,
    descricao,
    registrado_por: await usuarioAtualId(),
  })
  if (error) throw error
}

export async function mudarSituacao(edicaoId, chave) {
  const m = MUDANCAS_SITUACAO[chave]
  const { data, error } = await supabase
    .from('edicao')
    .update({ avaliacao_exposicao_status: m.para })
    .eq('id', edicaoId)
    .eq('avaliacao_exposicao_status', m.de)
    .select('id')
  if (error) throw error
  if (!data?.length) throw new ErroPainel('A situação da avaliação mudou enquanto a tela estava aberta. Os dados foram atualizados; confira e tente de novo.')
  await registrarOcorrencia({ edicaoId, tipo: 'outro', descricao: m.ocorrencia })
}

export async function ativarSuplencia({ edicaoId, cadeira, motivo, fichasDoTitular }) {
  const { error } = await supabase
    .from('comite_cadeira')
    .update({ suplente_ativo: true, suplente_ativado_em: new Date().toISOString() })
    .eq('id', cadeira.id)
  if (error) throw error
  await registrarOcorrencia({
    edicaoId,
    cadeiraId: cadeira.id,
    tipo: 'suplencia_ativada',
    descricao: `Suplência ativada na cadeira de ${cadeira.titular_nome}. Motivo: ${motivo.trim()}. Acesso ${cadeira.suplente_usuario} liberado. Fichas já enviadas pelo titular mantidas: ${fichasDoTitular}.`,
  })
}

export async function desativarSuplencia({ edicaoId, cadeira }) {
  const { error } = await supabase
    .from('comite_cadeira')
    .update({ suplente_ativo: false, operador_nome: null, operador_instituicao: null })
    .eq('id', cadeira.id)
  if (error) throw error
  const quem = cadeira.operador_nome
    ? ` O acesso estava em uso por ${cadeira.operador_nome}${cadeira.operador_instituicao ? ` (${cadeira.operador_instituicao})` : ''}.`
    : ''
  await registrarOcorrencia({
    edicaoId,
    cadeiraId: cadeira.id,
    tipo: 'suplencia_desativada',
    descricao: `Suplência desativada na cadeira de ${cadeira.titular_nome}. Acesso ${cadeira.suplente_usuario} bloqueado.${quem}`,
  })
}

export async function reabrirFicha({ edicaoId, ficha, cadeira, estande, justificativa }) {
  const { data, error } = await supabase
    .from('avaliacao_exposicao')
    .update({ status: 'rascunho', enviado_em: null, updated_at: new Date().toISOString() })
    .eq('id', ficha.id)
    .eq('status', 'enviada')
    .select('id')
  if (error) throw error
  if (!data?.length) throw new ErroPainel('Esta ficha já não estava enviada. Os dados foram atualizados.')
  await registrarOcorrencia({
    edicaoId,
    cadeiraId: cadeira.id,
    tipo: 'ficha_reaberta',
    descricao: `Ficha do estande ${estande.numero} (${estande.titulo}) reaberta para a cadeira de ${cadeira.titular_nome}. Justificativa: ${justificativa.trim()}.`,
  })
}

// Zera o ensaio: apaga fichas e ocorrências da edição e desliga as suplências.
export async function limparAvaliacao(edicaoId) {
  const { data: edicao, error: e0 } = await supabase.from('edicao').select('avaliacao_exposicao_status').eq('id', edicaoId).maybeSingle()
  if (e0) throw e0
  if (edicao?.avaliacao_exposicao_status !== 'fechada') throw new ErroPainel('A avaliação precisa estar fechada para ser limpa.')

  const { error: e1 } = await supabase.from('avaliacao_exposicao').delete().eq('edicao_id', edicaoId)
  if (e1) throw e1
  const { error: e2 } = await supabase.from('avaliacao_exposicao_ocorrencia').delete().eq('edicao_id', edicaoId)
  if (e2) throw e2
  const { error: e3 } = await supabase
    .from('comite_cadeira')
    .update({ suplente_ativo: false, suplente_ativado_em: null, operador_nome: null, operador_instituicao: null })
    .eq('edicao_id', edicaoId)
  if (e3) throw e3
}
