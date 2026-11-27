import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, ChevronRight, Clock, FileDown, Loader2, Lock, Medal, RefreshCw, Trash2, Trophy, Unlock, UserCheck, UserX,
} from 'lucide-react'
import { useAdmin } from '@/contexts/AdminContext'
import { Modal } from '@/components/common/Modal'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { CRITERIOS, formatarNota, formatarHora } from '@/lib/avaliacaoExposicao'
import {
  DATA_ENCERRAMENTO, SITUACAO_AVALIACAO, MUDANCAS_SITUACAO,
  carregarPainel, calcularClassificacao, resumoAvaliacao, enviadasDaCadeira, rotuloCadeira, mensagemErro,
  mudarSituacao, ativarSuplencia, desativarSuplencia, reabrirFicha, limparAvaliacao,
} from '@/lib/avaliacaoComite'
import { gerarPDFResultadoAvaliacao } from '@/lib/resultadoAvaliacaoEstandesPdf'

const INTERVALO_ATUALIZACAO_MS = 15000
const PALAVRA_LIMPAR = 'LIMPAR'

const CARTAO = 'bg-[var(--dv-superficie)] border border-[var(--dv-borda)] rounded-[var(--dv-raio-md)]'
const TITULO_BLOCO = 'font-[family-name:var(--dv-fonte-titulo)] text-lg font-semibold text-[var(--dv-marinho)]'

// Selos de premiação (texto escuro sobre fundo claro, sempre com a palavra).
// Ouro/prata/bronze não têm cor própria na paleta DINOV: uso provisório das
// cores de situação mais próximas, com o ícone de medalha.
const SELO_PREMIACAO = {
  ouro: { classe: 'dv-selo--atencao', icone: Medal },
  prata: { classe: 'dv-selo--neutro', icone: Medal },
  bronze: { classe: 'bg-[var(--dv-acento-laranja-claro)] text-[var(--dv-texto)]', icone: Medal },
  trofeu: { classe: 'bg-[var(--dv-primaria-clara)] text-[var(--dv-primaria-texto)]', icone: Trophy },
  aguardando: { classe: 'bg-[var(--dv-superficie)] text-[var(--dv-texto-secundario)] border border-[var(--dv-borda)]', icone: Clock },
}

function SeloPremiacao({ linha }) {
  if (linha.empate && linha.posicao <= 3) return <SeloEmpate />
  const s = SELO_PREMIACAO[linha.premiacao.tipo]
  const Icone = s.icone
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={cn('dv-selo whitespace-nowrap', s.classe)}><Icone className="w-3.5 h-3.5" aria-hidden="true" />{linha.premiacao.texto}</span>
      {linha.empate && <SeloEmpate />}
    </span>
  )
}

function SeloEmpate() {
  return <span className="dv-selo dv-selo--erro whitespace-nowrap"><AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />Empate — decisão do Presidente do CMCT</span>
}

function Indicador({ rotulo, valor, de, detalhe, progresso, children }) {
  return (
    <div className={cn(CARTAO, 'p-4 flex flex-col gap-1.5')}>
      <span className="text-sm text-[var(--dv-texto-secundario)]">{rotulo}</span>
      {children ?? (
        <span className="font-[family-name:var(--dv-fonte-titulo)] text-3xl font-bold text-[var(--dv-marinho)]">
          {valor}{de !== undefined && <span className="text-lg text-[var(--dv-texto-secundario)]"> / {de}</span>}
        </span>
      )}
      {progresso !== undefined && (
        <div className="h-2 rounded-full bg-[var(--dv-marinho-claro)]" aria-hidden="true">
          <div className="h-full rounded-full bg-[var(--dv-primaria)] transition-all" style={{ width: `${Math.min(100, progresso * 100)}%` }} />
        </div>
      )}
      {detalhe && <span className="text-xs text-[var(--dv-texto-secundario)]">{detalhe}</span>}
    </div>
  )
}

function CaixaErro({ children }) {
  if (!children) return null
  return (
    <div role="alert" className="rounded-[var(--dv-raio-sm)] bg-[var(--dv-erro-fundo)] px-4 py-3 text-sm text-[var(--dv-erro)] flex items-start gap-2">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /><span>{children}</span>
    </div>
  )
}

// Modal de confirmação próprio do painel (nunca window.confirm/prompt).
// `campo`: texto obrigatório (motivo/justificativa). `palavra`: o usuário
// precisa digitá-la para liberar o botão.
function ModalConfirmacao({ aberto, titulo, children, rotuloBotao, perigoso, campo, palavra, aoFechar, aoConfirmar }) {
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState(null)

  const valido = campo ? texto.trim().length >= 3 : palavra ? texto.trim() === palavra : true

  async function confirmar() {
    if (!valido || enviando) return
    setEnviando(true)
    setErro(null)
    try {
      await aoConfirmar(texto)
    } catch (e) {
      setErro(e.message)
      setEnviando(false)
    }
  }

  return (
    <Modal open={aberto} onClose={enviando ? () => {} : aoFechar} title={titulo} size="md">
      <div className="space-y-4">
        <div className="text-sm text-[var(--dv-texto)] space-y-2">{children}</div>
        {campo && (
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-[var(--dv-texto)]">{campo.rotulo} <span className="text-[var(--dv-erro)]">(obrigatório)</span></span>
            <textarea
              value={texto}
              onChange={e => setTexto(e.target.value)}
              rows={3}
              maxLength={300}
              placeholder={campo.exemplo}
              className="w-full rounded-[var(--dv-raio-sm)] border border-[var(--dv-borda)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--dv-primaria)]"
              autoFocus
            />
          </label>
        )}
        {palavra && (
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-[var(--dv-texto)]">Para confirmar, digite <strong>{palavra}</strong>:</span>
            <input
              value={texto}
              onChange={e => setTexto(e.target.value)}
              className="w-full rounded-[var(--dv-raio-sm)] border border-[var(--dv-borda)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--dv-primaria)]"
              autoFocus
            />
          </label>
        )}
        <CaixaErro>{erro}</CaixaErro>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={aoFechar} disabled={enviando}>Cancelar</Button>
          <Button variant={perigoso ? 'destructive' : 'default'} onClick={confirmar} disabled={!valido || enviando}>
            {enviando && <Loader2 className="animate-spin" />}{rotuloBotao}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function DetalheEstande({ linha, cadeiras, situacao, aoFechar, aoReabrir }) {
  if (!linha) return null
  const { estande } = linha
  return (
    <Modal open onClose={aoFechar} title={`Estande ${estande.numero} · fichas do Comitê`} size="xl">
      <div className="space-y-4">
        <div className="space-y-0.5">
          <p className="font-semibold text-[var(--dv-texto)]">{estande.titulo}</p>
          <p className="text-sm text-[var(--dv-texto-secundario)]">{estande.escola} · Orientação: {estande.orientador}</p>
          <p className="text-sm text-[var(--dv-texto-secundario)]">
            Média das fichas enviadas: <strong className="text-[var(--dv-marinho)]">{linha.media === null ? '—' : formatarNota(linha.media)}</strong> · {linha.enviadas}/{cadeiras.length} fichas
          </p>
        </div>
        {linha.fichasEstande.map(({ cadeira, ficha }) => {
          const enviada = ficha?.status === 'enviada'
          const porSuplente = ficha && ficha.preenchido_por !== cadeira.titular_user_id
          return (
            <div key={cadeira.id} className={cn(CARTAO, 'p-4 space-y-3')}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[var(--dv-marinho)]">{rotuloCadeira(cadeira)} · {cadeira.titular_nome}</p>
                  {ficha && (
                    <p className="text-xs text-[var(--dv-texto-secundario)]">
                      Preenchida por: {porSuplente ? `suplente (${cadeira.suplente_usuario})${ficha.operador_nome ? ` — ${ficha.operador_nome}` : ''}` : 'titular'}
                    </p>
                  )}
                </div>
                {!ficha && <span className="dv-selo dv-selo--atencao">Não iniciada</span>}
                {ficha?.status === 'rascunho' && <span className="dv-selo dv-selo--info">Em preenchimento</span>}
                {ficha?.status === 'arquivada' && <span className="dv-selo dv-selo--neutro">Arquivada</span>}
                {enviada && <span className="dv-selo dv-selo--sucesso">Enviada às {formatarHora(ficha.enviado_em)}</span>}
              </div>
              {ficha && (
                <>
                  <table className="w-full text-sm">
                    <tbody>
                      {CRITERIOS.map(c => (
                        <tr key={c.chave} className="border-t border-[var(--dv-divisoria)]">
                          <td className="py-1.5 pr-3 text-[var(--dv-texto)]"><strong>{c.letra})</strong> {c.texto}</td>
                          <td className="py-1.5 text-right font-semibold tabular-nums w-16">{formatarNota(ficha[c.chave])}</td>
                        </tr>
                      ))}
                      <tr className="border-t border-[var(--dv-borda)]">
                        <td className="py-1.5 pr-3 font-semibold text-[var(--dv-marinho)]">Total</td>
                        <td className="py-1.5 text-right font-bold text-[var(--dv-marinho)] tabular-nums">{formatarNota(ficha.total)} <span className="text-xs font-normal text-[var(--dv-texto-secundario)]">/ 10</span></td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="text-sm text-[var(--dv-texto-secundario)]"><span className="font-medium text-[var(--dv-texto)]">Observação:</span> {ficha.observacao || 'sem observação.'}</p>
                </>
              )}
              {enviada && (
                <div className="flex justify-end">
                  <Button
                    variant="outline" size="sm"
                    onClick={() => aoReabrir({ ficha, cadeira, estande })}
                    disabled={situacao !== 'aberta'}
                    title={situacao !== 'aberta' ? 'Para reabrir uma ficha, a avaliação precisa estar aberta.' : undefined}
                  >
                    <Unlock />Reabrir ficha
                  </Button>
                </div>
              )}
            </div>
          )
        })}
        {situacao !== 'aberta' && linha.enviadas > 0 && (
          <p className="text-xs text-[var(--dv-texto-secundario)]">Só é possível reabrir uma ficha com a avaliação aberta, para que o avaliador possa corrigi-la e enviá-la de novo.</p>
        )}
      </div>
    </Modal>
  )
}

export function AvaliacaoComite() {
  const { edicaoSelecionada } = useAdmin()
  const edicaoId = edicaoSelecionada?.id

  const [dadosCarregados, setDados] = useState(null)
  const [erroCarga, setErroCarga] = useState(null)
  const [atualizadoEm, setAtualizadoEm] = useState(null)
  const [atualizando, setAtualizando] = useState(false)
  const [acao, setAcao] = useState(null)
  const [detalheId, setDetalheId] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [gerandoPdf, setGerandoPdf] = useState(false)
  const emAndamento = useRef(false)

  const carregar = useCallback(async () => {
    if (!edicaoId || emAndamento.current === edicaoId) return
    emAndamento.current = edicaoId
    setAtualizando(true)
    try {
      const d = await carregarPainel(edicaoId)
      setDados(d)
      setErroCarga(null)
      setAtualizadoEm(new Date())
    } catch (e) {
      setErroCarga(`${mensagemErro(e, 'carregar a avaliação')} A tela tenta de novo a cada 15 segundos.`)
    } finally {
      emAndamento.current = null
      setAtualizando(false)
    }
  }, [edicaoId])

  // Atualização ao vivo: recarrega a cada 15 s enquanto a tela estiver aberta.
  useEffect(() => {
    const primeira = setTimeout(carregar, 0)
    const t = setInterval(carregar, INTERVALO_ATUALIZACAO_MS)
    return () => { clearTimeout(primeira); clearInterval(t) }
  }, [carregar])

  // Ao trocar de edição, os dados da anterior não aparecem enquanto a nova carrega.
  const dados = dadosCarregados?.edicao?.id === edicaoId ? dadosCarregados : null
  const classificacao = useMemo(() => (dados ? calcularClassificacao(dados) : []), [dados])
  const resumo = useMemo(() => (dados ? resumoAvaliacao(dados) : null), [dados])
  const situacao = dados?.edicao?.avaliacao_exposicao_status ?? 'fechada'
  const cadeiraPorId = useMemo(() => Object.fromEntries((dados?.cadeiras ?? []).map(c => [c.id, c])), [dados])
  const linhaDetalhe = classificacao.find(l => l.estande.id === detalheId) ?? null
  const dataEncerramento = DATA_ENCERRAMENTO[edicaoId]

  async function executar(fn, mensagemOk, textoErro) {
    try {
      await fn()
    } catch (e) {
      await carregar()
      throw new Error(mensagemErro(e, textoErro), { cause: e })
    }
    setAcao(null)
    setAviso(mensagemOk)
    await carregar()
  }

  function gerarPdf() {
    setGerandoPdf(true)
    setAviso(null)
    // Deixa a tela mostrar o "Gerando…" antes do trabalho pesado do jsPDF.
    setTimeout(() => {
      try {
        gerarPDFResultadoAvaliacao({
          edicao: dados.edicao, dataEncerramento, cadeiras: dados.cadeiras,
          fichas: dados.fichas, ocorrencias: dados.ocorrencias, classificacao,
        })
      } catch {
        setErroCarga('Não foi possível gerar o PDF. Tente de novo; se continuar, recarregue a página.')
      } finally {
        setGerandoPdf(false)
      }
    }, 30)
  }

  if (!edicaoId || (!dados && !erroCarga)) {
    return <p className="text-sm text-[var(--dv-texto-secundario)] py-10 text-center">Carregando a avaliação dos estandes…</p>
  }

  if (!dados) {
    return <div className="max-w-xl"><CaixaErro>{erroCarga}</CaixaErro></div>
  }

  if (dados.cadeiras.length === 0) {
    return (
      <div className={cn(CARTAO, 'p-6 max-w-2xl')}>
        <h1 className={TITULO_BLOCO}>Avaliação dos estandes</h1>
        <p className="text-sm text-[var(--dv-texto-secundario)] mt-2">Esta edição não tem Comitê Avaliador cadastrado para a avaliação dos estandes.</p>
      </div>
    )
  }

  const infoSituacao = SITUACAO_AVALIACAO[situacao] ?? SITUACAO_AVALIACAO.fechada
  const totalCadeiras = dados.cadeiras.length

  // ------------------------------------------------------------- modais
  let modal = null
  if (acao?.tipo === 'situacao') {
    const m = MUDANCAS_SITUACAO[acao.chave]
    modal = (
      <ModalConfirmacao
        key={acao.tipo} aberto titulo={m.titulo} rotuloBotao={m.botao} perigoso={acao.chave === 'encerrar'}
        aoFechar={() => setAcao(null)}
        aoConfirmar={() => executar(() => mudarSituacao(edicaoId, acao.chave), `${m.ocorrencia}.`, 'mudar a situação da avaliação')}
      >
        <p>{m.texto}</p>
        {acao.chave === 'encerrar' && resumo.enviadas < resumo.esperadas && (
          <p className="text-[var(--dv-atencao)] font-medium">Atenção: ainda faltam {resumo.esperadas - resumo.enviadas} fichas para enviar.</p>
        )}
      </ModalConfirmacao>
    )
  } else if (acao?.tipo === 'ativar') {
    const c = acao.cadeira
    const doTitular = dados.fichas.filter(f => f.cadeira_id === c.id && f.status === 'enviada' && f.preenchido_por === c.titular_user_id).length
    modal = (
      <ModalConfirmacao
        key={acao.tipo} aberto titulo="Ativar a suplência?" rotuloBotao="Ativar suplência"
        campo={{ rotulo: 'Motivo da suplência', exemplo: 'Ex.: indisposição do titular' }}
        aoFechar={() => setAcao(null)}
        aoConfirmar={(motivo) => executar(
          () => ativarSuplencia({ edicaoId, cadeira: c, motivo, fichasDoTitular: `${doTitular} de ${resumo.totalEstandes}` }),
          `Suplência ativada na ${rotuloCadeira(c).toLowerCase()}.`, 'ativar a suplência',
        )}
      >
        <p>{rotuloCadeira(c)} · titular <strong>{c.titular_nome}</strong>.</p>
        <p>O acesso <strong>{c.suplente_usuario}</strong> passa a funcionar. O suplente avalia só os estandes que o titular ainda não enviou ({doTitular} de {resumo.totalEstandes} já enviados pelo titular).</p>
      </ModalConfirmacao>
    )
  } else if (acao?.tipo === 'desativar') {
    const c = acao.cadeira
    modal = (
      <ModalConfirmacao
        key={acao.tipo} aberto titulo="Desativar a suplência?" rotuloBotao="Desativar suplência" perigoso
        aoFechar={() => setAcao(null)}
        aoConfirmar={() => executar(() => desativarSuplencia({ edicaoId, cadeira: c }), `Suplência desativada na ${rotuloCadeira(c).toLowerCase()}.`, 'desativar a suplência')}
      >
        <p>{rotuloCadeira(c)} · titular <strong>{c.titular_nome}</strong>.</p>
        <p>O acesso <strong>{c.suplente_usuario}</strong> deixa de funcionar{c.operador_nome ? <> e o nome informado (<strong>{c.operador_nome}</strong>) é apagado da cadeira</> : ''}. As fichas já enviadas pelo suplente continuam valendo.</p>
      </ModalConfirmacao>
    )
  } else if (acao?.tipo === 'reabrirFicha') {
    const { ficha, cadeira, estande } = acao
    modal = (
      <ModalConfirmacao
        key={acao.tipo} aberto titulo="Reabrir esta ficha?" rotuloBotao="Reabrir ficha"
        campo={{ rotulo: 'Justificativa', exemplo: 'Ex.: o avaliador pediu para corrigir uma nota marcada por engano' }}
        aoFechar={() => setAcao(null)}
        aoConfirmar={(justificativa) => executar(
          () => reabrirFicha({ edicaoId, ficha, cadeira, estande, justificativa }),
          `Ficha do estande ${estande.numero} reaberta para a ${rotuloCadeira(cadeira).toLowerCase()}.`, 'reabrir a ficha',
        )}
      >
        <p>Estande <strong>{estande.numero}</strong> · {rotuloCadeira(cadeira)} ({cadeira.titular_nome}).</p>
        <p>A ficha volta para rascunho: sai da classificação até o avaliador enviá-la de novo.</p>
      </ModalConfirmacao>
    )
  } else if (acao?.tipo === 'limpar') {
    modal = (
      <ModalConfirmacao
        key={acao.tipo} aberto titulo="Limpar a avaliação (ensaio)?" rotuloBotao="Limpar avaliação" perigoso palavra={PALAVRA_LIMPAR}
        aoFechar={() => setAcao(null)}
        aoConfirmar={() => executar(() => limparAvaliacao(edicaoId), 'Avaliação limpa. O painel está pronto para o dia do evento.', 'limpar a avaliação')}
      >
        <p>Use só para zerar o ensaio. Serão <strong>apagadas</strong> todas as fichas ({dados.fichas.length}) e ocorrências ({dados.ocorrencias.length}) desta edição, as suplências serão desativadas e os nomes informados pelos suplentes, apagados.</p>
        <p className="font-medium text-[var(--dv-erro)]">Isto não pode ser desfeito.</p>
      </ModalConfirmacao>
    )
  }

  // ---------------------------------------------------------------- tela
  return (
    <div className="space-y-5 max-w-[1280px]">
      {/* 1. Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm text-[var(--dv-texto-secundario)]">
            PIBIC Jr {dados.edicao?.ano_referencia} · Encerramento{dataEncerramento ? ` · ${dataEncerramento}` : ''}
          </p>
          <h1 className="font-[family-name:var(--dv-fonte-titulo)] text-3xl font-bold text-[var(--dv-marinho)]">Avaliação dos estandes</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {situacao === 'fechada' && (
            <Button onClick={() => setAcao({ tipo: 'situacao', chave: 'abrir' })}><Unlock />Abrir avaliação</Button>
          )}
          {situacao === 'aberta' && (
            <Button variant="outline" onClick={() => setAcao({ tipo: 'situacao', chave: 'encerrar' })}><Lock />Encerrar avaliação</Button>
          )}
          {situacao === 'encerrada' && (
            <>
              <span className="dv-selo dv-selo--sucesso"><Lock className="w-3.5 h-3.5" aria-hidden="true" />Encerrada</span>
              <Button variant="ghost" size="sm" onClick={() => setAcao({ tipo: 'situacao', chave: 'reabrir' })}>Reabrir avaliação</Button>
            </>
          )}
          <Button
            variant={resumo.todasEnviadas ? 'default' : 'secondary'}
            onClick={gerarPdf}
            disabled={!resumo.todasEnviadas || gerandoPdf}
            title={!resumo.todasEnviadas ? `Disponível quando as ${resumo.esperadas} fichas estiverem enviadas.` : undefined}
          >
            {gerandoPdf ? <Loader2 className="animate-spin" /> : <FileDown />}
            {gerandoPdf ? 'Gerando o PDF…' : resumo.todasEnviadas ? 'Gerar resultado oficial (PDF)' : `Gerar resultado oficial (PDF) · disponível com ${resumo.esperadas}/${resumo.esperadas}`}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--dv-texto-secundario)]">
        <span className="inline-flex items-center gap-1">
          <RefreshCw className={cn('w-3.5 h-3.5', atualizando && 'animate-spin')} aria-hidden="true" />
          Atualizado às {atualizadoEm?.toLocaleTimeString('pt-BR')} · a tela se atualiza sozinha a cada 15 segundos
        </span>
        <button type="button" onClick={carregar} className="underline text-[var(--dv-primaria-texto)] hover:text-[var(--dv-marinho)]">Atualizar agora</button>
      </div>

      <CaixaErro>{erroCarga}</CaixaErro>
      {aviso && (
        <div role="status" className="rounded-[var(--dv-raio-sm)] bg-[var(--dv-sucesso-fundo)] px-4 py-3 text-sm text-[var(--dv-sucesso)] flex items-center justify-between gap-3">
          <span>{aviso}</span>
          <button type="button" onClick={() => setAviso(null)} className="text-xs underline">Fechar</button>
        </div>
      )}

      {/* 2. Indicadores */}
      <div className="grid grid-cols-4 gap-4">
        <Indicador rotulo="Fichas enviadas" valor={resumo.enviadas} de={resumo.esperadas} progresso={resumo.esperadas ? resumo.enviadas / resumo.esperadas : 0} />
        <Indicador rotulo="Estandes completos" valor={resumo.completos} de={resumo.totalEstandes} detalhe={`Com as ${totalCadeiras} fichas enviadas`} />
        <Indicador rotulo="Suplências ativas" valor={resumo.suplenciasAtivas} detalhe={`de ${totalCadeiras} cadeiras do Comitê`} />
        <Indicador rotulo="Situação da avaliação" detalhe={infoSituacao.detalhe}>
          <span className={cn('dv-selo self-start mt-1.5 text-sm', infoSituacao.classe)}>{infoSituacao.texto}</span>
        </Indicador>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        {/* 3. Classificação */}
        <section className={cn(CARTAO, 'flex-[999_1_620px] min-w-0 p-5 space-y-3')}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={TITULO_BLOCO}>Classificação{resumo.completos < resumo.totalEstandes ? ' parcial' : ''}</h2>
            <span className="text-xs text-[var(--dv-texto-secundario)]">Média das fichas enviadas · desempate pelos critérios a → e</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[var(--dv-marinho)] text-white text-left">
                  <th className="px-3 py-2.5 font-semibold">Posição</th>
                  <th className="px-3 py-2.5 font-semibold">Nº</th>
                  <th className="px-3 py-2.5 font-semibold">Projeto</th>
                  <th className="px-3 py-2.5 font-semibold">Fichas</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Média</th>
                  <th className="px-3 py-2.5 font-semibold">Premiação</th>
                  <th className="w-6" aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {classificacao.map(l => (
                  <tr
                    key={l.estande.id}
                    onClick={() => setDetalheId(l.estande.id)}
                    className="border-b border-[var(--dv-divisoria)] cursor-pointer hover:bg-[var(--dv-fundo)]"
                  >
                    <td className="px-3 py-2.5 font-bold text-[var(--dv-marinho)]">{l.posicao ? `${l.posicao}º` : '—'}</td>
                    <td className="px-3 py-2.5 tabular-nums">{l.estande.numero}</td>
                    <td className="px-3 py-2.5">
                      <button type="button" className="text-left" onClick={(e) => { e.stopPropagation(); setDetalheId(l.estande.id) }}>
                        <span className="block font-semibold text-[var(--dv-texto)] line-clamp-2">{l.estande.titulo}</span>
                        <span className="block text-xs text-[var(--dv-texto-secundario)]">{l.estande.orientador}</span>
                      </button>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-[var(--dv-texto-secundario)]">{l.enviadas}/{totalCadeiras}</td>
                    <td className={cn('px-3 py-2.5 text-right tabular-nums', l.completo ? 'font-bold text-[var(--dv-texto)]' : 'text-[var(--dv-texto-secundario)]')}>
                      {l.media === null ? '—' : formatarNota(l.media)}
                    </td>
                    <td className="px-3 py-2.5"><SeloPremiacao linha={l} /></td>
                    <td className="pr-2 text-[var(--dv-texto-secundario)]"><ChevronRight className="w-4 h-4" aria-hidden="true" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-[var(--dv-texto-secundario)]">
            A classificação só é oficial quando os {resumo.totalEstandes} estandes tiverem as {totalCadeiras} fichas enviadas.
            Selos (item 18.5.2 do edital) para os 3 primeiros; troféu para as demais equipes classificadas. Clique num estande para ver as fichas.
          </p>
        </section>

        <div className="flex-[1_1_380px] min-w-0 space-y-5">
          {/* 4. Cadeiras */}
          <section className={cn(CARTAO, 'p-5 space-y-3')}>
            <h2 className={TITULO_BLOCO}>Comitê Avaliador · cadeiras</h2>
            {dados.cadeiras.map(c => {
              const enviadas = enviadasDaCadeira(dados.fichas, c.id)
              const quem = c.suplente_ativo ? (c.operador_nome ? `suplente ${c.operador_nome}` : 'suplente (aguardando identificação)') : 'titular'
              return (
                <div key={c.id} className="border border-[var(--dv-divisoria)] rounded-[var(--dv-raio-sm)] p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--dv-texto)]">{rotuloCadeira(c)} · {c.titular_nome}</p>
                      <p className="text-xs text-[var(--dv-texto-secundario)]">{c.titular_instituicao || '—'} · avaliando: {quem}</p>
                    </div>
                    <span className={cn('dv-selo whitespace-nowrap', c.suplente_ativo ? 'dv-selo--atencao' : 'dv-selo--sucesso')}>
                      {c.suplente_ativo ? 'Suplência ativa' : 'Titular'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-[var(--dv-marinho-claro)]" aria-hidden="true">
                      <div className="h-full rounded-full bg-[var(--dv-primaria)]" style={{ width: `${resumo.totalEstandes ? (enviadas / resumo.totalEstandes) * 100 : 0}%` }} />
                    </div>
                    <span className="text-xs tabular-nums text-[var(--dv-texto-secundario)]">{enviadas}/{resumo.totalEstandes}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--dv-divisoria)] pt-2">
                    <span className="text-xs text-[var(--dv-texto-secundario)]">
                      Suplente: <strong className="text-[var(--dv-texto)]">{c.suplente_usuario}</strong> · {c.suplente_ativo ? `ativo desde ${formatarHora(c.suplente_ativado_em)}` : 'inativo'}
                    </span>
                    {c.suplente_ativo ? (
                      <Button variant="outline" size="sm" className="text-[var(--dv-erro)] border-[var(--dv-erro)]" onClick={() => setAcao({ tipo: 'desativar', cadeira: c })}>
                        <UserX />Desativar suplência
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => setAcao({ tipo: 'ativar', cadeira: c })}>
                        <UserCheck />Ativar suplência
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
            <p className="text-xs text-[var(--dv-texto-secundario)] leading-relaxed">
              Cada estande recebe uma ficha por cadeira. O suplente conclui só os estandes que o titular não enviou. O acesso de suplência só funciona depois de ativado aqui.
            </p>
          </section>

          {/* 5. Ocorrências */}
          <section className={cn(CARTAO, 'p-5 space-y-3')}>
            <h2 className={TITULO_BLOCO}>Ocorrências</h2>
            {dados.ocorrencias.length === 0 ? (
              <p className="text-sm text-[var(--dv-texto-secundario)]">Nenhuma ocorrência registrada.</p>
            ) : (
              <ol className="space-y-2.5">
                {dados.ocorrencias.map(o => (
                  <li key={o.id} className="text-sm leading-snug flex gap-2">
                    <span className="font-semibold tabular-nums text-[var(--dv-marinho)] shrink-0">{formatarHora(o.created_at)}</span>
                    <span>
                      <span className="text-[var(--dv-texto-secundario)]">{rotuloCadeira(cadeiraPorId[o.cadeira_id])} · </span>
                      {o.descricao}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      {/* 8. Limpar ensaio */}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--dv-divisoria)] pt-4">
        {situacao === 'encerrada' && (
          <Button variant="ghost" size="sm" className="text-[var(--dv-texto-secundario)]" onClick={() => setAcao({ tipo: 'situacao', chave: 'fechar' })}>
            Voltar a avaliação para "fechada"
          </Button>
        )}
        <span className="text-xs text-[var(--dv-texto-secundario)]">
          {situacao === 'fechada' ? 'Depois do ensaio, zere as fichas antes do evento.' : 'Para limpar o ensaio, a avaliação precisa estar fechada.'}
        </span>
        <Button
          variant="ghost" size="sm"
          className="text-[var(--dv-erro)] hover:text-[var(--dv-erro)]"
          disabled={situacao !== 'fechada'}
          onClick={() => setAcao({ tipo: 'limpar' })}
        >
          <Trash2 />Limpar avaliação (ensaio)
        </Button>
      </div>

      <DetalheEstande
        linha={acao?.tipo === 'reabrirFicha' ? null : linhaDetalhe}
        cadeiras={dados.cadeiras}
        situacao={situacao}
        aoFechar={() => setDetalheId(null)}
        aoReabrir={(alvo) => setAcao({ tipo: 'reabrirFicha', ...alvo })}
      />
      {modal}
    </div>
  )
}
