// src/lib/pagamentos.js
//
// Regras de negócio de elegibilidade e geração de pagamentos das bolsas do
// PibicJr — geração idempotente por ciclo, cálculo de elegibilidade (relatório
// mensal enviado, frequência, CND, saldo de contrato) e a regra de
// desligamento automático após 2 ciclos consecutivos de CND irregular.
//
// Nada de UI aqui — apenas funções puras/testáveis sobre o Supabase.

import { supabase } from '@/lib/supabase'
import { relatorioEntregue, relatorioDoProjeto } from '@/lib/relatorioMensal'

function hojeISO() {
  return new Date().toISOString().slice(0, 10)
}

// ── Documentação obrigatória do bolsista (Fase 22) ────────────────────────
// Mesma lista/regra usada em OrientadorBolsistas.jsx, SubstituicoesPainel.jsx
// e lib/substituicoes.js — reimplementada aqui em separado por simplicidade
// (padrão já adotado no projeto), mas as quatro precisam ficar em sincronia
// (Edital 13.5). Bolsistas substitutos não precisam da anuência da direção
// (Anexo V) — ver Fase 21 (claude/facitec-conecta-fase21-anexo-v-anexo-iii.md).
// Usada para bloquear a liberação de pagamento de um bolsista com
// documentação incompleta — ver Fase 22 (claude/facitec-conecta-fase22-...).
function calcIdade(dataNasc) {
  if (!dataNasc) return null
  const hoje = new Date()
  const nasc = new Date(dataNasc)
  let age = hoje.getFullYear() - nasc.getFullYear()
  const m = hoje.getMonth() - nasc.getMonth()
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) age--
  return age
}

function isMenor(dataNasc) {
  const idade = calcIdade(dataNasc)
  return idade !== null && idade < 18
}

const DOCS_BASE_KEYS = ['doc_identidade_aluno', 'doc_declaracao_matricula', 'doc_anuencia_direcao', 'doc_autorizacao_imagem']
const DOCS_MENOR_KEYS = ['doc_autorizacao_responsavel', 'doc_identidade_responsavel']

function documentacaoCompleta(beneficiario) {
  if (beneficiario?.beneficiario_tipo !== 'bolsista') return true
  const base = beneficiario.ehSubstituto ? DOCS_BASE_KEYS.filter(k => k !== 'doc_anuencia_direcao') : DOCS_BASE_KEYS
  const chaves = isMenor(beneficiario.dataNascimento) ? [...base, ...DOCS_MENOR_KEYS] : base
  return chaves.every(k => Boolean(beneficiario[k]))
}

// ── 1 — Beneficiários pagáveis da edição ─────────────────────────────────
// Orientadores de projetos 'selecionado' + bolsistas ativos de tipo
// titular/bolsista desses projetos (voluntário nunca é pagável).
export async function listarBeneficiariosPagaveis(edicaoId) {
  const { data: projetos, error: eProj } = await supabase
    .from('projeto')
    .select('id, orientador_id')
    .eq('edicao_id', edicaoId)
    .eq('status', 'selecionado')
  if (eProj) throw eProj
  if (!projetos?.length) return []

  const projetoIds = projetos.map(p => p.id)
  const orientadorIds = [...new Set(projetos.map(p => p.orientador_id).filter(Boolean))]
  const orientadorIdPorProjeto = Object.fromEntries(projetos.map(p => [p.id, p.orientador_id]))

  const [{ data: orientadores, error: eOri }, { data: contratos, error: eCon }, { data: bolsistas, error: eBol }, { data: substituicoes, error: eSub }] = await Promise.all([
    supabase.from('orientador').select('id, nome_completo, cpf, codigo_facitec, codigo_orientador').in('id', orientadorIds),
    supabase.from('contrato').select('id, projeto_id, valor_bolsa_orientador, valor_bolsa_estudante').in('projeto_id', projetoIds),
    supabase.from('bolsista').select(`id, nome_completo, cpf, codigo_facitec, codigo_bolsista, projeto_id, tipo, status,
      data_nascimento, doc_identidade_aluno, doc_declaracao_matricula, doc_anuencia_direcao,
      doc_autorizacao_imagem, doc_autorizacao_responsavel, doc_identidade_responsavel`)
      .in('projeto_id', projetoIds).eq('status', 'ativo').in('tipo', ['titular', 'bolsista']),
    supabase.from('substituicao_bolsista').select('bolsista_entrou_id').in('projeto_id', projetoIds),
  ])
  if (eOri) throw eOri
  if (eCon) throw eCon
  if (eBol) throw eBol
  if (eSub) throw eSub

  const idsSubstitutos = new Set((substituicoes ?? []).map(s => s.bolsista_entrou_id).filter(Boolean))
  const contratoPorProjeto = Object.fromEntries((contratos ?? []).map(c => [c.projeto_id, c]))
  const orientadorPorId = Object.fromEntries((orientadores ?? []).map(o => [o.id, o]))

  const itens = []

  for (const orientador of orientadores ?? []) {
    const projeto = projetos.find(p => p.orientador_id === orientador.id)
    const contrato = projeto ? contratoPorProjeto[projeto.id] : null
    itens.push({
      beneficiario_tipo: 'orientador',
      id: orientador.id,
      nome: orientador.nome_completo,
      cpf: orientador.cpf,
      valor_padrao: Number(contrato?.valor_bolsa_orientador ?? 1000),
      orientador_id: orientador.id,
      contrato_id: contrato?.id ?? null,
      codigo_facitec: orientador.codigo_facitec ?? orientador.codigo_orientador ?? null,
    })
  }

  for (const bolsista of bolsistas ?? []) {
    const orientadorId = orientadorIdPorProjeto[bolsista.projeto_id]
    const contrato = contratoPorProjeto[bolsista.projeto_id]
    itens.push({
      beneficiario_tipo: 'bolsista',
      id: bolsista.id,
      nome: bolsista.nome_completo,
      cpf: bolsista.cpf,
      valor_padrao: Number(contrato?.valor_bolsa_estudante ?? 300),
      orientador_id: orientadorId ?? null,
      contrato_id: contrato?.id ?? null,
      codigo_facitec: bolsista.codigo_facitec ?? bolsista.codigo_bolsista ?? null,
      codigo_bolsista: bolsista.codigo_bolsista ?? null,
      // Usados só pelo cálculo de elegibilidade (documentação obrigatória,
      // Fase 22) — não vão para o PDF diretamente.
      ehSubstituto: idsSubstitutos.has(bolsista.id),
      dataNascimento: bolsista.data_nascimento,
      doc_identidade_aluno: bolsista.doc_identidade_aluno,
      doc_declaracao_matricula: bolsista.doc_declaracao_matricula,
      doc_anuencia_direcao: bolsista.doc_anuencia_direcao,
      doc_autorizacao_imagem: bolsista.doc_autorizacao_imagem,
      doc_autorizacao_responsavel: bolsista.doc_autorizacao_responsavel,
      doc_identidade_responsavel: bolsista.doc_identidade_responsavel,
    })
  }

  return itens
}

// ── 4 — CND vigente ───────────────────────────────────────────────────────
// Registro mais recente (maior data_validade) ainda válido na data de
// referência.
export async function buscarCndVigente(beneficiarioTipo, id, dataReferencia) {
  const idField = beneficiarioTipo === 'orientador' ? 'orientador_id' : 'bolsista_id'
  const { data, error } = await supabase
    .from('cnd_documento')
    .select('*')
    .eq(idField, id)
    .gte('data_validade', dataReferencia)
    .order('data_validade', { ascending: false })
    .limit(1)
  if (error) throw error
  return data?.[0] ?? null
}

// ── 2 — Geração idempotente dos pagamentos do ciclo ──────────────────────
export async function gerarPagamentosDoCiclo(edicaoId, cicloId) {
  const beneficiarios = await listarBeneficiariosPagaveis(edicaoId)
  if (!beneficiarios.length) return 0

  const { data: existentes, error: eExist } = await supabase
    .from('pagamento')
    .select('beneficiario_tipo, orientador_id, bolsista_id')
    .eq('ciclo_id', cicloId)
  if (eExist) throw eExist

  const chavesExistentes = new Set(
    (existentes ?? []).map(p => `${p.beneficiario_tipo}:${p.beneficiario_tipo === 'orientador' ? p.orientador_id : p.bolsista_id}`)
  )

  const hoje = hojeISO()
  let criados = 0

  for (const item of beneficiarios) {
    const chave = `${item.beneficiario_tipo}:${item.id}`
    if (chavesExistentes.has(chave)) continue

    const cndVigente = await buscarCndVigente(item.beneficiario_tipo, item.id, hoje)

    const payload = {
      edicao_id: edicaoId,
      beneficiario_tipo: item.beneficiario_tipo,
      orientador_id: item.orientador_id,
      bolsista_id: item.beneficiario_tipo === 'bolsista' ? item.id : null,
      ciclo_id: cicloId,
      contrato_id: item.contrato_id,
      codigo_facitec_beneficiario: item.codigo_facitec,
      valor: item.valor_padrao,
      status: 'pendente',
      cnd_status: cndVigente ? 'regular' : 'nao_verificado',
      cnd_verificado_em: cndVigente ? new Date().toISOString() : null,
      origem: 'geracao_automatica',
    }

    const { error: eIns } = await supabase.from('pagamento').insert(payload)
    if (eIns) throw eIns
    criados++
  }

  return criados
}

// ── Relatório do ciclo que vale para uma parcela ──────────────────────────
// A liberação verifica o relatório pelo PROJETO da parcela (contrato →
// projeto), nunca pelo orientador_id gravado nela: numa substituição de
// orientador, as parcelas já geradas continuam no nome de quem as recebeu,
// mas o relatório do ciclo pode ter sido enviado pelo orientador atual (ou
// pelo anterior). `projetoIdPorContrato` é um mapa contrato_id → projeto_id.
export function relatorioDoCicloParaPagamento(pagamento, relatoriosDoCiclo, projetoIdPorContrato) {
  const projetoId = projetoIdPorContrato?.[pagamento.contrato_id] ?? null
  return relatorioDoProjeto(relatoriosDoCiclo, projetoId)
}

// ── 3 — Elegibilidade de um pagamento ─────────────────────────────────────
// `beneficiario` (opcional, Fase 22) é o item já enriquecido vindo de
// listarBeneficiariosPagaveis — carrega os campos de documentação e o flag
// ehSubstituto. Sem ele, a checagem de documentação é simplesmente pulada
// (comportamento antigo preservado para quem ainda chama sem esse parâmetro,
// como o contador de badge do Sidebar).
export async function calcularElegibilidade(pagamento, relatorioDoCiclo, saldoContrato, beneficiario = null) {
  if (pagamento.status === 'pago') {
    return { estado: 'pago', motivo: null }
  }
  if (pagamento.status === 'solicitado') {
    return { estado: 'solicitado', motivo: null }
  }
  if (pagamento.status === 'cancelado') {
    return { estado: 'cancelado', motivo: null }
  }

  if (!relatorioEntregue(relatorioDoCiclo)) {
    return { estado: 'pendente_requisito', motivo: 'Relatório não enviado' }
  }

  if (pagamento.beneficiario_tipo === 'bolsista') {
    const frequencia = (relatorioDoCiclo.frequencia_bolsistas ?? []).find(f => f.bolsista_id === pagamento.bolsista_id)
    if (!frequencia || frequencia.cumpriu_75_porcento === false) {
      return { estado: 'pendente_requisito', motivo: 'Frequência abaixo de 75%' }
    }
    if (beneficiario && !documentacaoCompleta(beneficiario)) {
      return { estado: 'documentacao_pendente', motivo: 'Documentação obrigatória do bolsista está incompleta — confira na aba Bolsistas do orientador.' }
    }
  }

  if (pagamento.cnd_status !== 'regular') {
    return { estado: 'retido_cnd', motivo: 'CND irregular ou não conferida' }
  }

  if (saldoContrato.disponivel < Number(pagamento.valor) && !pagamento.liberado_manualmente) {
    return { estado: 'bloqueado_saldo', motivo: 'Ultrapassa o saldo do contrato' }
  }

  return { estado: 'liberado', motivo: null }
}

// ── 5 — Saldo do contrato ─────────────────────────────────────────────────
// "Pago" = já confirmado pelo Financeiro. "Comprometido" = processo enviado
// à DAF ('solicitado') mas ainda não confirmado. Pagamentos ainda
// 'pendente' (nem sequer enviados) não reservam saldo — ver Prompt 03.
//
// `excluirPagamentoIds` (opcional) tira do cálculo os pagamentos do próprio
// lote que está sendo emitido/reimpresso agora — evita que, ao reimprimir
// uma FSPB já enviada (portanto já 'solicitado' no banco), o próprio lote
// seja contado dentro de "comprometido" E de novo por fora (o total impresso
// na ficha), duplicando o valor.
//
// `antesDoNumeroCiclo` (opcional) restringe a soma a pagamentos de ciclos
// com numero_ciclo MENOR que o informado. Sem isso, a ficha de um ciclo
// anterior (ex.: Ciclo 1) reimpressa depois que um ciclo seguinte (Ciclo 2)
// já foi enviado à DAF passaria a contar o Ciclo 2 como "já comprometido" —
// olhando pra frente na linha do tempo, o que não faz sentido para o
// "saldo até este ciclo" de uma ficha mais antiga. Com o filtro, cada ficha
// só soma o que veio estritamente antes dela mesma.
export async function calcularSaldoContrato(contratoId, excluirPagamentoIds = [], antesDoNumeroCiclo = null) {
  const [{ data: contrato, error: eCon }, { data: pagamentos, error: ePag }] = await Promise.all([
    supabase.from('contrato').select('valor_global').eq('id', contratoId).single(),
    supabase
      .from('pagamento')
      .select('id, valor, status, ciclo:ciclo_id(numero_ciclo)')
      .eq('contrato_id', contratoId)
      .in('status', ['solicitado', 'pago']),
  ])
  if (eCon) throw eCon
  if (ePag) throw ePag

  const excluirSet = new Set(excluirPagamentoIds ?? [])
  const considerados = (pagamentos ?? [])
    .filter(p => !excluirSet.has(p.id))
    .filter(p => antesDoNumeroCiclo == null || (p.ciclo?.numero_ciclo ?? Infinity) < antesDoNumeroCiclo)

  const reservado = Number(contrato?.valor_global ?? 0)
  const pago = considerados.filter(p => p.status === 'pago').reduce((s, p) => s + Number(p.valor ?? 0), 0)
  const comprometido = considerados.filter(p => p.status === 'solicitado').reduce((s, p) => s + Number(p.valor ?? 0), 0)

  return { reservado, pago, comprometido, disponivel: reservado - pago - comprometido }
}

// ── 6/7 — Ações sobre pagamentos ──────────────────────────────────────────

// ── 6a — Numeração institucional FSPB (Ficha de Solicitação de Pagamento de
// Bolsa) ─────────────────────────────────────────────────────────────────
// Gerada uma única vez por lote enviado à DAF, via a função de banco
// gerar_numero_fspb (sequencial atômico por ano_exercicio). Reimpressões do
// relatório devem reaproveitar o número já gravado em
// pagamento.solicitacao_pagamento_id — ver buscarNumeroFspbDoLote.
export async function criarSolicitacaoPagamento({ contratoId, orientadorId, ciclo, criadoPor, anoExercicio }) {
  const ano = anoExercicio ?? new Date().getFullYear()
  const { data: numeroData, error: eNum } = await supabase.rpc('gerar_numero_fspb', { p_ano: ano })
  if (eNum) throw eNum
  const { sequencial, numero_fspb: numeroFspb } = Array.isArray(numeroData) ? numeroData[0] : numeroData

  const { data: solicitacao, error: eIns } = await supabase
    .from('solicitacao_pagamento')
    .insert({
      numero_sequencial: sequencial,
      ano_exercicio: ano,
      numero_fspb: numeroFspb,
      contrato_id: contratoId ?? null,
      orientador_id: orientadorId ?? null,
      ciclo: ciclo ?? null,
      criado_por: criadoPor ?? null,
    })
    .select()
    .single()
  if (eIns) throw eIns
  return solicitacao
}

// Etapa 1→2: Coordenação envia o processo à DAF/Financeiro. Ainda não é
// pagamento confirmado — não mexe em data_pagamento. Gera a FSPB do lote e
// vincula todos os pagamentos enviados a ela.
export async function enviarParaPagamento({ pagamentoIds, contratoId, orientadorId, ciclo, criadoPor, anoExercicio }) {
  if (!pagamentoIds?.length) return

  // Trava de segurança (Fase 22): nunca permitir o envio de um pagamento
  // cujo bolsista já foi substituído — mesmo que ele tenha chegado até aqui
  // por algum caminho fora da tela normal do Financeiro (a tela já esconde
  // esses pagamentos da lista de seleção, mas essa checagem aqui garante
  // que a regra vale sempre, e não só quando a UI se comporta como esperado).
  const { data: pagsChecar, error: eChecar } = await supabase
    .from('pagamento')
    .select('id, beneficiario_tipo, bolsista_id')
    .in('id', pagamentoIds)
  if (eChecar) throw eChecar
  const bolsistaIdsChecar = [...new Set((pagsChecar ?? [])
    .filter(p => p.beneficiario_tipo === 'bolsista')
    .map(p => p.bolsista_id)
    .filter(Boolean))]
  if (bolsistaIdsChecar.length) {
    const { data: substituidos, error: eSubst } = await supabase
      .from('bolsista')
      .select('id, nome_completo')
      .in('id', bolsistaIdsChecar)
      .eq('status_bolsista', 'substituido')
    if (eSubst) throw eSubst
    if (substituidos?.length) {
      const nomes = substituidos.map(b => b.nome_completo).join(', ')
      throw new Error(`Não é possível enviar: ${nomes} já foi substituído(a). Verifique o histórico de substituições antes de prosseguir.`)
    }
  }

  const solicitacao = await criarSolicitacaoPagamento({ contratoId, orientadorId, ciclo, criadoPor, anoExercicio })
  const { error } = await supabase
    .from('pagamento')
    .update({
      status: 'solicitado',
      solicitado_em: new Date().toISOString(),
      solicitacao_pagamento_id: solicitacao.id,
    })
    .in('id', pagamentoIds)
  if (error) throw error
  return solicitacao
}

// Na prática o botão usado como "ação completa" de enviar+emitir é o
// "Emitir relatório para DAF", não o "Enviar para pagamento" — então antes
// de montar o PDF, garantimos que o lote selecionado já tem FSPB. Só cria
// uma ficha nova para os pagamentos que ainda não têm solicitacao_pagamento_id;
// os que já tiverem (reimpressão, ou reenvio parcial raro) mantêm a ficha
// original intocada. Se o lote inteiro já estava enviado, não faz nada e
// retorna null.
export async function garantirSolicitacaoPagamento({ pagamentoIds, contratoId, orientadorId, ciclo, criadoPor, anoExercicio }) {
  if (!pagamentoIds?.length) return null
  const { data: pagamentos, error } = await supabase
    .from('pagamento')
    .select('id, solicitacao_pagamento_id')
    .in('id', pagamentoIds)
  if (error) throw error

  const semFicha = (pagamentos ?? []).filter(p => !p.solicitacao_pagamento_id).map(p => p.id)
  if (!semFicha.length) return null

  return enviarParaPagamento({ pagamentoIds: semFicha, contratoId, orientadorId, ciclo, criadoPor, anoExercicio })
}

// Lê o numero_fspb já atribuído a um lote de pagamentos (para reimpressão do
// relatório) — nunca gera um número novo. Se os pagamentos do lote
// apontarem para fichas diferentes (não deveria acontecer em uso normal),
// assume a mais recente.
export async function buscarNumeroFspbDoLote(pagamentoIds) {
  if (!pagamentoIds?.length) return null
  const { data: pagamentos, error: ePag } = await supabase
    .from('pagamento')
    .select('solicitacao_pagamento_id')
    .in('id', pagamentoIds)
    .not('solicitacao_pagamento_id', 'is', null)
  if (ePag) throw ePag

  const fichaIds = [...new Set((pagamentos ?? []).map(p => p.solicitacao_pagamento_id))]
  if (!fichaIds.length) return null

  const { data: fichas, error: eFicha } = await supabase
    .from('solicitacao_pagamento')
    .select('numero_fspb, data_solicitacao')
    .in('id', fichaIds)
    .order('data_solicitacao', { ascending: false })
  if (eFicha) throw eFicha

  return fichas?.[0]?.numero_fspb ?? null
}

// ── Alertas de substituição no ciclo (Fase 22) ────────────────────────────
// Depois que um bolsista é substituído, um pagamento dele que ainda não
// tinha sido enviado (status 'pendente') simplesmente some da tela
// Financeiro, porque ela só lista beneficiários atualmente ativos — ver
// claude/facitec-conecta-fase22-seguranca-pagamentos-substituicao.md. Esta
// função detecta os dois riscos relacionados a uma substituição, para o
// ciclo selecionado, e devolve avisos explícitos em vez de deixar isso
// invisível:
//   1) pagamento pendente ainda em nome do bolsista substituído (não pode
//      ser enviado — ver a trava em enviarParaPagamento);
//   2) bolsista substituto sem nenhum pagamento gerado ainda para o ciclo.
export async function verificarSubstituicoesNoCiclo(edicaoId, cicloId) {
  if (!edicaoId || !cicloId) return []

  const { data: projetos, error: eProj } = await supabase
    .from('projeto')
    .select('id')
    .eq('edicao_id', edicaoId)
    .eq('status', 'selecionado')
  if (eProj) throw eProj
  const projetoIds = (projetos ?? []).map(p => p.id)
  if (!projetoIds.length) return []

  const { data: substituicoes, error: eSub } = await supabase
    .from('substituicao_bolsista')
    .select('bolsista_saiu_id, bolsista_entrou_id, projeto_id')
    .in('projeto_id', projetoIds)
  if (eSub) throw eSub
  if (!substituicoes?.length) return []

  const idsEnvolvidos = [...new Set(substituicoes.flatMap(s => [s.bolsista_saiu_id, s.bolsista_entrou_id]).filter(Boolean))]

  const [{ data: bolsistas, error: eBol }, { data: pagamentos, error: ePag }] = await Promise.all([
    supabase.from('bolsista').select('id, nome_completo, codigo_bolsista').in('id', idsEnvolvidos),
    supabase.from('pagamento').select('id, bolsista_id, status').eq('ciclo_id', cicloId).in('bolsista_id', idsEnvolvidos),
  ])
  if (eBol) throw eBol
  if (ePag) throw ePag

  const bolsistaPorId = Object.fromEntries((bolsistas ?? []).map(b => [b.id, b]))
  const pagamentoPorBolsista = Object.fromEntries((pagamentos ?? []).map(p => [p.bolsista_id, p]))

  const alertas = []
  for (const s of substituicoes) {
    const antigo = bolsistaPorId[s.bolsista_saiu_id]
    const novo = bolsistaPorId[s.bolsista_entrou_id]
    const pagAntigo = pagamentoPorBolsista[s.bolsista_saiu_id]
    const pagNovo = pagamentoPorBolsista[s.bolsista_entrou_id]

    if (pagAntigo && pagAntigo.status === 'pendente') {
      alertas.push({
        tipo: 'pagamento_bolsista_substituido',
        projetoId: s.projeto_id,
        mensagem: `${antigo?.nome_completo ?? 'Um bolsista'} (${antigo?.codigo_bolsista ?? '—'}) foi substituído(a) por ${novo?.nome_completo ?? '—'}, mas ainda há um pagamento pendente em nome dele(a) neste ciclo. Esse pagamento está bloqueado e não deve ser enviado.`,
      })
    }
    if (!pagNovo) {
      alertas.push({
        tipo: 'substituto_sem_pagamento',
        projetoId: s.projeto_id,
        mensagem: `${novo?.nome_completo ?? 'O bolsista substituto'} (${novo?.codigo_bolsista ?? '—'}) ainda não tem pagamento gerado para este ciclo. Clique em "Gerar pagamentos do ciclo" para incluí-lo, se já for o caso.`,
      })
    }
  }
  return alertas
}

// ── Histórico de pagamentos do contrato, ciclo a ciclo (Fase 22) ─────────
// Usado para a tabela-resumo extra na FSPB — uma camada adicional de
// transparência, complementar ao detalhamento do lote atual (não o
// substitui): mostra o que já foi efetivamente pago/enviado em cada ciclo
// do contrato, vaga a vaga, sinalizando claramente quando uma vaga trocou
// de bolsista. Só considera pagamentos já 'solicitado' ou 'pago' — o que
// ainda está 'pendente' não é histórico, é o próprio lote sendo emitido
// agora (e por isso só passa a aparecer aqui depois que a FSPB atual for
// gerada, já que ela mesma muda o status para 'solicitado' antes de montar
// o PDF — ver garantirSolicitacaoPagamento).
export async function buscarHistoricoPagamentosContrato(contratoId) {
  if (!contratoId) return []

  const { data: pagamentos, error: ePag } = await supabase
    .from('pagamento')
    .select('id, beneficiario_tipo, orientador_id, bolsista_id, valor, ciclo:ciclo_id(numero_ciclo, mes_referencia)')
    .eq('contrato_id', contratoId)
    .in('status', ['solicitado', 'pago'])
  if (ePag) throw ePag
  if (!pagamentos?.length) return []

  const orientadorIds = [...new Set(pagamentos.filter(p => p.beneficiario_tipo === 'orientador').map(p => p.orientador_id).filter(Boolean))]
  const bolsistaIds = [...new Set(pagamentos.filter(p => p.beneficiario_tipo === 'bolsista').map(p => p.bolsista_id).filter(Boolean))]

  const [{ data: orientadores, error: eOri }, { data: bolsistas, error: eBol }] = await Promise.all([
    orientadorIds.length
      ? supabase.from('orientador').select('id, nome_completo, codigo_orientador, codigo_facitec').in('id', orientadorIds)
      : Promise.resolve({ data: [] }),
    bolsistaIds.length
      ? supabase.from('bolsista').select('id, nome_completo, codigo_bolsista, projeto_id').in('id', bolsistaIds)
      : Promise.resolve({ data: [] }),
  ])
  if (eOri) throw eOri
  if (eBol) throw eBol

  const orientadorPorId = Object.fromEntries((orientadores ?? []).map(o => [o.id, o]))
  const bolsistaPorId = Object.fromEntries((bolsistas ?? []).map(b => [b.id, b]))

  // Etiqueta "(substituído)"/"(substituto)" ao lado do nome em qualquer
  // ciclo em que a pessoa aparecer — não só no ciclo da troca em si.
  const projetoIds = [...new Set((bolsistas ?? []).map(b => b.projeto_id).filter(Boolean))]
  const { data: substituicoes, error: eSub } = projetoIds.length
    ? await supabase.from('substituicao_bolsista').select('bolsista_saiu_id, bolsista_entrou_id').in('projeto_id', projetoIds)
    : { data: [] }
  if (eSub) throw eSub
  const idsSaiu = new Set((substituicoes ?? []).map(s => s.bolsista_saiu_id))
  const idsEntrou = new Set((substituicoes ?? []).map(s => s.bolsista_entrou_id))

  const grupos = {}
  for (const p of pagamentos) {
    const numeroCiclo = p.ciclo?.numero_ciclo ?? 0
    const mesReferencia = p.ciclo?.mes_referencia ?? '—'
    if (!grupos[numeroCiclo]) grupos[numeroCiclo] = { numero_ciclo: numeroCiclo, mes_referencia: mesReferencia, itens: [] }

    if (p.beneficiario_tipo === 'orientador') {
      const o = orientadorPorId[p.orientador_id]
      grupos[numeroCiclo].itens.push({
        codigo: o?.codigo_facitec ?? o?.codigo_orientador ?? '—',
        nome: o?.nome_completo ?? '—',
        tipo: 'orientador',
        valor: Number(p.valor ?? 0),
        tag: null,
      })
    } else {
      const b = bolsistaPorId[p.bolsista_id]
      grupos[numeroCiclo].itens.push({
        codigo: b?.codigo_bolsista ?? '—',
        nome: b?.nome_completo ?? '—',
        tipo: 'bolsista',
        valor: Number(p.valor ?? 0),
        tag: idsSaiu.has(p.bolsista_id) ? 'substituido' : idsEntrou.has(p.bolsista_id) ? 'substituto' : null,
      })
    }
  }

  return Object.values(grupos)
    .sort((a, b) => a.numero_ciclo - b.numero_ciclo)
    .map(g => ({
      ...g,
      itens: g.itens.sort((a, b) => {
        if (a.tipo !== b.tipo) return a.tipo === 'orientador' ? -1 : 1
        return (a.codigo ?? '').localeCompare(b.codigo ?? '')
      }),
    }))
}

// Data de validade mais recente de CND por beneficiário (não filtra por
// vigência — o relatório para a DAF mostra o que se sabia na hora, mesmo
// que já tenha vencido). Retorna um mapa `"tipo:id" -> data_validade`.
export async function buscarCndMaisRecentePorBeneficiario(beneficiarios) {
  const orientadorIds = beneficiarios.filter(b => b.beneficiario_tipo === 'orientador').map(b => b.id)
  const bolsistaIds = beneficiarios.filter(b => b.beneficiario_tipo === 'bolsista').map(b => b.id)

  const [{ data: cndOrientadores, error: e1 }, { data: cndBolsistas, error: e2 }] = await Promise.all([
    orientadorIds.length
      ? supabase.from('cnd_documento').select('orientador_id, data_validade').in('orientador_id', orientadorIds)
      : Promise.resolve({ data: [] }),
    bolsistaIds.length
      ? supabase.from('cnd_documento').select('bolsista_id, data_validade').in('bolsista_id', bolsistaIds)
      : Promise.resolve({ data: [] }),
  ])
  if (e1) throw e1
  if (e2) throw e2

  const mapa = {}
  for (const doc of cndOrientadores ?? []) {
    const chave = `orientador:${doc.orientador_id}`
    if (!mapa[chave] || doc.data_validade > mapa[chave]) mapa[chave] = doc.data_validade
  }
  for (const doc of cndBolsistas ?? []) {
    const chave = `bolsista:${doc.bolsista_id}`
    if (!mapa[chave] || doc.data_validade > mapa[chave]) mapa[chave] = doc.data_validade
  }
  return mapa
}

// Etapa 2→3: Financeiro confirmou o pagamento (comprovante em mãos) e a
// Coordenação registra a data real informada manualmente.
export async function confirmarPagamento(pagamentoIds, dataPagamento) {
  if (!pagamentoIds?.length || !dataPagamento) return
  const { error } = await supabase
    .from('pagamento')
    .update({ status: 'pago', data_pagamento: dataPagamento })
    .in('id', pagamentoIds)
  if (error) throw error
}

export async function liberarManualmente(pagamentoId, motivo) {
  const { error } = await supabase
    .from('pagamento')
    .update({ liberado_manualmente: true, motivo_liberacao_manual: motivo })
    .eq('id', pagamentoId)
  if (error) throw error
}

// ── 8 — Regra dos 2 ciclos consecutivos de CND irregular ──────────────────
// O desligamento em si (bolsista/orientador) é automático, mas o dinheiro
// represado não é — segue a mesma esteira manual (pendente→solicitado→pago):
// aqui só enviamos o processo à DAF (gerando a própria FSPB do lote, como no
// envio manual); a confirmação real do pagamento, com a data do
// comprovante, é feita depois via ConfirmarPagamentoModal.
export async function aplicarDesligamentoPorCnd(beneficiarioTipo, id, pagamentosIrregulares) {
  // Normalmente os pagamentos represados são todos do mesmo contrato (mesmo
  // vínculo ativo nos ciclos consecutivos), mas agrupamos por contrato_id
  // por segurança — cada grupo vira sua própria FSPB.
  const porContrato = new Map()
  for (const p of pagamentosIrregulares) {
    const lista = porContrato.get(p.contrato_id) ?? []
    lista.push(p)
    porContrato.set(p.contrato_id, lista)
  }

  const contratoIds = [...porContrato.keys()].filter(Boolean)
  const { data: contratos, error: eCon } = contratoIds.length
    ? await supabase.from('contrato').select('id, ano_exercicio').in('id', contratoIds)
    : { data: [], error: null }
  if (eCon) throw eCon
  const anoPorContrato = Object.fromEntries((contratos ?? []).map(c => [c.id, c.ano_exercicio]))

  for (const [contratoId, itens] of porContrato) {
    const cicloTexto = itens
      .map(p => (p.ciclo?.numero_ciclo != null ? `Ciclo ${p.ciclo.numero_ciclo}${p.ciclo.mes_referencia ? ` — ${p.ciclo.mes_referencia}` : ''}` : null))
      .filter(Boolean)
      .join('; ') || null

    const solicitacao = await criarSolicitacaoPagamento({
      contratoId,
      orientadorId: itens[0]?.orientador_id ?? null,
      ciclo: cicloTexto,
      criadoPor: 'Sistema (desligamento automático por CND irregular)',
      anoExercicio: anoPorContrato[contratoId],
    })

    const { error: ePag } = await supabase
      .from('pagamento')
      .update({
        status: 'solicitado',
        solicitado_em: new Date().toISOString(),
        solicitacao_pagamento_id: solicitacao.id,
        desligamento_automatico: true,
        observacoes: 'Liberado automaticamente após 2 ciclos de CND irregular',
      })
      .in('id', itens.map(p => p.id))
    if (ePag) throw ePag
  }

  if (beneficiarioTipo === 'bolsista') {
    const { error } = await supabase.from('bolsista').update({ status: 'desligado' }).eq('id', id)
    if (error) throw error
  } else {
    const { error } = await supabase.from('orientador').update({ status: 'desclassificado' }).eq('id', id)
    if (error) throw error
  }
}

export async function verificarCndConsecutiva(beneficiarioTipo, id) {
  const idField = beneficiarioTipo === 'orientador' ? 'orientador_id' : 'bolsista_id'
  const { data, error } = await supabase
    .from('pagamento')
    .select('id, cnd_status, contrato_id, orientador_id, ciclo:ciclo_id(numero_ciclo, mes_referencia)')
    .eq('beneficiario_tipo', beneficiarioTipo)
    .eq(idField, id)
    .not('ciclo_id', 'is', null)
    .order('numero_ciclo', { foreignTable: 'ciclo', ascending: false })
  if (error) throw error

  const irregulares = []
  for (const pagamento of data ?? []) {
    if (pagamento.cnd_status !== 'irregular') break
    irregulares.push(pagamento)
    if (irregulares.length === 2) break
  }

  if (irregulares.length >= 2) {
    await aplicarDesligamentoPorCnd(beneficiarioTipo, id, irregulares)
    return { desligado: true, beneficiarioTipo, id }
  }

  return null
}

// ── Badge do Sidebar — pagamentos em atenção no ciclo mais recente ────────
// Conta pagamentos com selo 'retido_cnd' ou 'bloqueado_saldo' no ciclo mais
// recente já aberto da edição (usado isoladamente do CndModal/Financeiro.jsx).
export async function contarPagamentosEmAtencao(edicaoId) {
  const { data: ciclos, error: eCic } = await supabase
    .from('relatorio_mensal_ciclo')
    .select('id, numero_ciclo, data_abertura')
    .eq('edicao_id', edicaoId)
  if (eCic) throw eCic

  const hoje = hojeISO()
  const abertos = (ciclos ?? []).filter(c => c.data_abertura <= hoje)
  if (!abertos.length) return 0
  const cicloRecente = abertos.reduce((max, c) => (c.numero_ciclo > max.numero_ciclo ? c : max))

  const [{ data: pagamentos, error: ePag }, { data: relatorios, error: eRel }] = await Promise.all([
    supabase.from('pagamento').select('*').eq('edicao_id', edicaoId).eq('ciclo_id', cicloRecente.id),
    supabase.from('relatorio_mensal').select('*').eq('ciclo_id', cicloRecente.id),
  ])
  if (ePag) throw ePag
  if (eRel) throw eRel
  if (!pagamentos?.length) return 0

  const contratoIds = [...new Set(pagamentos.map(p => p.contrato_id).filter(Boolean))]
  const [saldosArr, { data: contratos, error: eCon }] = await Promise.all([
    Promise.all(contratoIds.map(id => calcularSaldoContrato(id))),
    contratoIds.length
      ? supabase.from('contrato').select('id, projeto_id').in('id', contratoIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (eCon) throw eCon
  const saldoPorContrato = Object.fromEntries(contratoIds.map((id, i) => [id, saldosArr[i]]))
  const projetoIdPorContrato = Object.fromEntries((contratos ?? []).map(c => [c.id, c.projeto_id]))

  let contagem = 0
  for (const p of pagamentos) {
    const relatorio = relatorioDoCicloParaPagamento(p, relatorios, projetoIdPorContrato)
    const saldo = saldoPorContrato[p.contrato_id] ?? { reservado: 0, pago: 0, comprometido: 0, disponivel: 0 }
    const { estado } = await calcularElegibilidade(p, relatorio, saldo)
    if (estado === 'retido_cnd' || estado === 'bloqueado_saldo') contagem++
  }
  return contagem
}
