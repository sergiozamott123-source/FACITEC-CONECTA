// Avaliação dos estandes pelo Comitê de Acompanhamento (encerramento do
// PIBIC Jr — edital 01/2026, item 18.5.1). Uma ficha por estande por cadeira
// do Comitê. O banco (tabelas, RLS e RPCs) é a fonte da verdade; aqui ficam só
// os textos, a formatação e o rascunho guardado no celular.

export const CRITERIOS = [
  { chave: 'nota_a', letra: 'a', texto: 'Qualidade do protótipo apresentado' },
  { chave: 'nota_b', letra: 'b', texto: 'Escalabilidade / viabilidade do projeto apresentado' },
  { chave: 'nota_c', letra: 'c', texto: 'Qualidade da apresentação e visual dos produtos expostos' },
  { chave: 'nota_d', letra: 'd', texto: 'Organização / desenvoltura da equipe na apresentação do projeto' },
  { chave: 'nota_e', letra: 'e', texto: 'Organização do estande da equipe na exposição do projeto' },
]

export const OPCOES_NOTA = [
  { valor: 2, rotulo: 'Totalmente' },
  { valor: 1.5, rotulo: 'Satisfatoriamente' },
  { valor: 1, rotulo: 'Parcialmente' },
  { valor: 0.5, rotulo: 'Pouco' },
  { valor: 0, rotulo: 'Insuficiente' },
]

export const LIMITE_OBSERVACAO = 300

export const notasVazias = () => ({ nota_a: null, nota_b: null, nota_c: null, nota_d: null, nota_e: null })

// 2 → "2,0" · 1.5 → "1,5"
export function formatarNota(valor) {
  if (valor === null || valor === undefined) return '–'
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

export function formatarHora(dataIso) {
  if (!dataIso) return ''
  return new Date(dataIso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

// "PIBIC26-007" → 7 (número do estande). Sem dígitos no código, usa a posição na lista.
export function numeroEstande(codigoInscricao, posicao) {
  const m = String(codigoInscricao ?? '').match(/(\d+)\s*$/)
  return m ? Number(m[1]) : posicao + 1
}

export const AVISO_EDICAO = {
  fechada: 'A avaliação ainda não foi aberta pela Secretaria Executiva',
  encerrada: 'A avaliação foi encerrada pela Secretaria Executiva',
}

// Falha de rede (sem sinal): o supabase-js devolve o erro do fetch.
export function ehFalhaDeRede(erro) {
  if (!erro) return false
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const msg = String(erro.message ?? erro)
  return /failed to fetch|networkerror|load failed|network request failed/i.test(msg) && !erro.code
}

// Erros do banco traduzidos para o comitê. O 42501 (RLS) tem várias causas
// possíveis; quem chama recarrega a ficha e a edição para dizer qual foi.
export function mensagemErroBanco(erro) {
  if (!erro) return null
  if (ehFalhaDeRede(erro)) return 'Sem conexão com a internet. Confira o sinal e tente de novo.'
  switch (erro.code) {
    case '42501':
      return 'Não foi possível salvar esta ficha. A avaliação pode estar fechada ou a ficha já foi enviada.'
    case '23514':
      return 'Alguma nota está com valor inválido. Escolha novamente as notas e tente de novo.'
    case '22001':
      return `A observação passou do limite de ${LIMITE_OBSERVACAO} caracteres.`
    case 'PGRST301':
    case 'PGRST303':
      return 'Sua sessão expirou. Entre de novo para continuar.'
    default:
      return 'Não foi possível salvar agora. Tente de novo em instantes. Se o problema continuar, procure a Secretaria Executiva.'
  }
}

// ---- Rascunho guardado no celular (para não perder nada se o sinal cair) ----

const chaveLocal = (cadeiraId, projetoId) => `comite_rascunho:${cadeiraId}:${projetoId}`

export function lerRascunhoLocal(cadeiraId, projetoId) {
  try {
    const bruto = localStorage.getItem(chaveLocal(cadeiraId, projetoId))
    return bruto ? JSON.parse(bruto) : null
  } catch {
    return null
  }
}

export function gravarRascunhoLocal(cadeiraId, projetoId, dados) {
  try {
    localStorage.setItem(chaveLocal(cadeiraId, projetoId), JSON.stringify({ ...dados, alteradoEm: new Date().toISOString() }))
  } catch { /* armazenamento cheio ou bloqueado: segue só com o servidor */ }
}

export function apagarRascunhoLocal(cadeiraId, projetoId) {
  try { localStorage.removeItem(chaveLocal(cadeiraId, projetoId)) } catch { /* nada a fazer */ }
}
