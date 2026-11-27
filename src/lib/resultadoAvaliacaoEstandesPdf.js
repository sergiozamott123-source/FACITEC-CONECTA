// src/lib/resultadoAvaliacaoEstandesPdf.js
//
// PDF oficial do resultado da avaliação dos estandes pelo Comitê Avaliador
// (encerramento do PIBIC Jr — edital 01/2026, itens 18.5.1 e 18.5.2).
// Segue o modelo único A4 da Identidade Visual DINOV (documentoDinov.js).

import {
  criarDocumento, titulo, paragrafo, secao, linhaCampo, garantirEspaco, assinatura, localData,
  finalizarDocumento, fonte, DV, rgb, MARGEM, AREA, INICIO_CONTEUDO, FIM_CONTEUDO, selo,
} from '@/lib/documentoDinov'
import { CRITERIOS, formatarNota } from '@/lib/avaliacaoExposicao'
import { operadoresSuplentes } from '@/lib/avaliacaoComite'

export const NOME_ARQUIVO_RESULTADO = 'Resultado_Avaliacao_Estandes_PibicJr2026.pdf'

const fmtMedia = (v) => (v === null || v === undefined ? '—' : formatarNota(v))

function dataHora(iso) {
  const d = new Date(iso)
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}

// Tabela de classificação com quebra de linha no título do projeto.
function tabelaClassificacao(doc, cadeiras, linhas, y) {
  const larguraCadeira = 14
  const colunas = [
    { titulo: 'Pos.', largura: 11 },
    { titulo: 'Nº', largura: 9 },
    { titulo: 'Projeto · orientador(a)', largura: 0 },
    ...cadeiras.map(c => ({ titulo: `Cad. ${c.ordem}`, largura: larguraCadeira, alinhar: 'right' })),
    { titulo: 'Média', largura: 14, alinhar: 'right' },
    { titulo: 'Premiação', largura: 30 },
  ]
  const fixas = colunas.reduce((s, c) => s + c.largura, 0)
  colunas[2].largura = AREA.largura - fixas

  const hCab = 8
  let yy = y
  const desenharCab = () => {
    doc.setFillColor(...rgb(DV.base.marinho))
    doc.rect(MARGEM.esquerda, yy, AREA.largura, hCab, 'F')
    fonte(doc, 'textoSemi', 8, '#FFFFFF')
    let x = MARGEM.esquerda
    colunas.forEach(c => {
      doc.text(c.titulo, c.alinhar === 'right' ? x + c.largura - 2 : x + 2, yy + 5.3, { align: c.alinhar === 'right' ? 'right' : 'left' })
      x += c.largura
    })
    yy += hCab
  }
  desenharCab()

  linhas.forEach((l, i) => {
    fonte(doc, 'textoSemi', 8.5, DV.base.texto)
    const tit = doc.splitTextToSize(l.estande.titulo || '—', colunas[2].largura - 4)
    fonte(doc, 'texto', 7.5, DV.base.textoSecundario)
    const ori = doc.splitTextToSize(l.estande.orientador || '—', colunas[2].largura - 4)
    const premio = l.empate && l.posicao <= 3 ? ['Empate — decisão', 'do Presidente do CMCT'] : [l.premiacao.texto]
    const h = Math.max(7, 3 + tit.length * 3.7 + ori.length * 3.3 + 1.5, 3 + premio.length * 3.6 + 1.5)

    if (yy + h > FIM_CONTEUDO) { doc.addPage(); yy = INICIO_CONTEUDO; desenharCab() }
    if (i % 2 === 1) { doc.setFillColor(...rgb(DV.base.fundo)); doc.rect(MARGEM.esquerda, yy, AREA.largura, h, 'F') }

    const base = yy + 4.6
    let x = MARGEM.esquerda
    fonte(doc, 'titulo', 9, DV.base.marinho)
    doc.text(l.posicao ? `${l.posicao}º` : '—', x + 2, base)
    x += colunas[0].largura
    fonte(doc, 'texto', 8.5, DV.base.texto)
    doc.text(String(l.estande.numero), x + 2, base)
    x += colunas[1].largura
    fonte(doc, 'textoSemi', 8.5, DV.base.texto)
    doc.text(tit, x + 2, base, { lineHeightFactor: 1.2 })
    fonte(doc, 'texto', 7.5, DV.base.textoSecundario)
    doc.text(ori, x + 2, base + tit.length * 3.7, { lineHeightFactor: 1.2 })
    x += colunas[2].largura
    fonte(doc, 'texto', 8.5, DV.base.texto)
    l.fichasEstande.forEach(({ ficha }) => {
      doc.text(ficha?.status === 'enviada' ? formatarNota(ficha.total) : '—', x + larguraCadeira - 2, base, { align: 'right' })
      x += larguraCadeira
    })
    fonte(doc, 'textoNegrito', 8.5, DV.base.marinho)
    doc.text(fmtMedia(l.media), x + 14 - 2, base, { align: 'right' })
    x += 14
    fonte(doc, 'textoSemi', 8, DV.base.texto)
    doc.text(premio, x + 2, base, { lineHeightFactor: 1.2 })

    doc.setDrawColor(...rgb(DV.base.divisoria)); doc.setLineWidth(0.2)
    doc.line(MARGEM.esquerda, yy + h, MARGEM.esquerda + AREA.largura, yy + h)
    yy += h
  })
  return yy + 6
}

/**
 * @param {object} p
 * @param {object} p.edicao        { ano_referencia }
 * @param {string} p.dataEncerramento  "09/12/2026"
 * @param {Array}  p.cadeiras, p.fichas, p.ocorrencias
 * @param {Array}  p.classificacao  saída de calcularClassificacao
 */
export function gerarPDFResultadoAvaliacao({ edicao, dataEncerramento, cadeiras, fichas, ocorrencias, classificacao }) {
  const geradoEm = new Date()
  const ano = edicao?.ano_referencia ?? 2026
  const doc = criarDocumento({ tituloPdf: `Resultado da Avaliação dos Estandes — Encerramento do PIBIC Jr ${ano}` })

  let y = titulo(doc, {
    chapeu: `PIBIC Jr ${ano} · Encerramento${dataEncerramento ? ` · ${dataEncerramento}` : ''}`,
    texto: `Resultado da Avaliação dos Estandes — Encerramento do PIBIC Jr ${ano}`,
  })
  y = paragrafo(doc, `Documento gerado em ${dataHora(geradoEm)}, com as ${fichas.filter(f => f.status === 'enviada').length} fichas enviadas pelo Comitê Avaliador, conforme os itens 18.5.1 e 18.5.2 do Edital FACITEC 01/2026.`, y, { tamanho: 10 })

  // Composição do Comitê
  y = secao(doc, 'Composição do Comitê Avaliador', y)
  cadeiras.forEach(c => {
    const operadores = operadoresSuplentes(fichas, c)
    const titular = `${c.titular_nome}${c.titular_instituicao ? ` — ${c.titular_instituicao}` : ''} (titular)`
    y = linhaCampo(doc, `Cadeira ${c.ordem}`, titular, y, { larguraRotulo: 24 })
    if (operadores.length) {
      y = linhaCampo(doc, '', `Suplência (acesso ${c.suplente_usuario}) usada por: ${operadores.join(', ')}`, y - 1, { larguraRotulo: 24 })
    }
  })

  // Classificação
  y = secao(doc, 'Classificação', y + 2)
  y = tabelaClassificacao(doc, cadeiras, classificacao, y)
  fonte(doc, 'texto', 7.5, DV.base.textoSecundario)
  y = garantirEspaco(doc, y, 8)
  doc.text(doc.splitTextToSize('Cad. = total da ficha de cada cadeira (0 a 10). Média = média dos totais das fichas enviadas, com uma casa decimal. Premiação conforme o item 18.5.2: selo ouro (1º), prata (2º) e bronze (3º); troféu para as demais equipes classificadas.', AREA.largura), MARGEM.esquerda, y)
  y += 10

  // Critérios e desempate
  y = secao(doc, 'Critérios e desempate aplicados', y)
  CRITERIOS.forEach(c => {
    y = linhaCampo(doc, `${c.letra})`, `${c.texto} — de 0 a 2 pontos`, y, { larguraRotulo: 8 })
  })
  y = paragrafo(doc, 'Cada ficha soma de 0 a 10 pontos. A classificação segue a média dos totais das três fichas de cada estande. Em caso de empate na média, vence o estande com a maior média no critério a; persistindo, nos critérios b, c, d e e, nesta ordem. Persistindo o empate após todos os critérios, a decisão cabe ao Presidente do CMCT.', y + 1, { tamanho: 10 })
  const empatados = classificacao.filter(l => l.empate)
  if (empatados.length) {
    y = garantirEspaco(doc, y, 8)
    selo(doc, 'Empate', 'atencao', MARGEM.esquerda, y)
    fonte(doc, 'texto', 9, DV.base.texto)
    doc.text(`Estandes empatados após todos os critérios: ${empatados.map(l => `nº ${l.estande.numero} (${l.posicao}º)`).join(', ')} — decisão do Presidente do CMCT.`, MARGEM.esquerda + 18, y, { maxWidth: AREA.largura - 18 })
    y += 10
  }

  // Ocorrências
  y = secao(doc, 'Ocorrências', y)
  if (!ocorrencias.length) {
    y = paragrafo(doc, 'Nenhuma ocorrência registrada.', y, { tamanho: 10 })
  } else {
    const porId = Object.fromEntries(cadeiras.map(c => [c.id, c]))
    ocorrencias.forEach(o => {
      const cad = o.cadeira_id ? `Cadeira ${porId[o.cadeira_id]?.ordem ?? '?'}` : 'Geral'
      y = linhaCampo(doc, `${dataHora(o.created_at)}`, `${cad} · ${o.descricao}`, y, { larguraRotulo: 32 })
    })
  }

  // Assinaturas
  y = garantirEspaco(doc, y + 4, 30)
  y = localData(doc, y + 2, geradoEm)
  y += 10
  cadeiras.forEach(c => {
    y = assinatura(doc, { nome: c.titular_nome, cargo: `Membro do Comitê Avaliador · Cadeira ${c.ordem}`, y: y + 8 })
  })

  finalizarDocumento(doc, { geradoEm })
  doc.save(NOME_ARQUIVO_RESULTADO)
}
