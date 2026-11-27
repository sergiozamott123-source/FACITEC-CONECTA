import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, CloudOff, Lock } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useComite } from '@/contexts/ComiteContext'
import {
  AVISO_EDICAO,
  CRITERIOS,
  LIMITE_OBSERVACAO,
  OPCOES_NOTA,
  apagarRascunhoLocal,
  ehFalhaDeRede,
  formatarHora,
  formatarNota,
  gravarRascunhoLocal,
  lerRascunhoLocal,
  mensagemErroBanco,
  notasVazias,
  numeroEstande,
} from '@/lib/avaliacaoExposicao'
import { CaixaErro } from './LoginComite'

const ATRASO_RASCUNHO_MS = 1000
const INTERVALO_REENVIO_MS = 15000

const notasDaFicha = (f) => ({ nota_a: f.nota_a, nota_b: f.nota_b, nota_c: f.nota_c, nota_d: f.nota_d, nota_e: f.nota_e })
const numeroOuNulo = (v) => (v === null || v === undefined ? null : Number(v))
const normalizarNotas = (n) => Object.fromEntries(CRITERIOS.map(c => [c.chave, numeroOuNulo(n?.[c.chave])]))

// Destino do QR Code afixado em cada estande: /comite/estande/:projetoId
export function FichaEstande() {
  const { projetoId } = useParams()
  const { user, cadeira, ehSuplente } = useComite()
  const navigate = useNavigate()

  const [estande, setEstande] = useState(null)
  const [numero, setNumero] = useState(null)
  const [ficha, setFicha] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erroCarga, setErroCarga] = useState(null)

  const [notas, setNotas] = useState(notasVazias)
  const [observacao, setObservacao] = useState('')
  // ocioso | pendente | salvando | salvo | offline
  const [salvamento, setSalvamento] = useState({ estado: 'ocioso', em: null })
  const [erroSalvar, setErroSalvar] = useState(null)
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, setEnviando] = useState(false)

  // Controle do rascunho automático. "versao" sobe a cada alteração;
  // "versaoSalva" é a última que o banco confirmou.
  const dadosRef = useRef({ notas: notasVazias(), observacao: '' })
  const versaoRef = useRef(0)
  const versaoSalvaRef = useRef(0)
  const timerRef = useRef(null)
  const salvandoRef = useRef(null) // promessa do salvamento em andamento
  const repetirRef = useRef(false)
  const contextoRef = useRef({})

  const statusEdicao = estande?.avaliacao_exposicao_status
  const edicaoAberta = statusEdicao === 'aberta'
  const travadaPeloTitular = ficha?.status === 'enviada' && ehSuplente && ficha.preenchido_por === cadeira.titular_user_id
  const editavel = !!estande && edicaoAberta && (!ficha || ficha.status === 'rascunho')

  // Busca estande e ficha. Na primeira carga, decide entre o rascunho do
  // celular e o do banco (vale o mais recente que ainda não foi enviado).
  const carregar = useCallback(async ({ inicial }) => {
    const [resEstandes, resFicha] = await Promise.all([
      supabase.rpc('listar_estandes_comite'),
      supabase.from('avaliacao_exposicao').select('*').eq('projeto_id', projetoId).eq('cadeira_id', cadeira.id).maybeSingle(),
    ])
    if (resEstandes.error || resFicha.error) {
      return { falhou: true, rede: ehFalhaDeRede(resEstandes.error ?? resFicha.error) }
    }
    const lista = resEstandes.data ?? []
    const posicao = lista.findIndex(e => e.projeto_id === projetoId)
    const est = posicao >= 0 ? lista[posicao] : null
    const fic = resFicha.data ?? null
    setEstande(est)
    setNumero(est ? numeroEstande(est.codigo_inscricao, posicao) : null)
    setFicha(fic)

    if (inicial && est) {
      const local = lerRascunhoLocal(cadeira.id, projetoId)
      const fichaAberta = !fic || fic.status === 'rascunho'
      let valores = { notas: fic ? normalizarNotas(notasDaFicha(fic)) : notasVazias(), observacao: fic?.observacao ?? '' }
      let restaurouLocal = false
      if (!fichaAberta) {
        apagarRascunhoLocal(cadeira.id, projetoId)
      } else if (local && (!fic || new Date(local.alteradoEm) > new Date(fic.updated_at))) {
        valores = { notas: normalizarNotas(local.notas), observacao: local.observacao ?? '' }
        restaurouLocal = true
      } else {
        apagarRascunhoLocal(cadeira.id, projetoId)
      }
      dadosRef.current = valores
      setNotas(valores.notas)
      setObservacao(valores.observacao)
      if (restaurouLocal) {
        // Com a edição fechada, o rascunho fica só no celular até ela abrir.
        if (est.avaliacao_exposicao_status === 'aberta') {
          versaoRef.current += 1
          setSalvamento({ estado: 'pendente', em: null })
          timerRef.current = setTimeout(() => contextoRef.current.salvarRascunho?.(), ATRASO_RASCUNHO_MS)
        }
      } else if (fic) {
        setSalvamento({ estado: 'salvo', em: fic.updated_at })
      }
    }
    return { estande: est, ficha: fic }
  }, [projetoId, cadeira.id])

  useEffect(() => {
    let ativo = true
    carregar({ inicial: true }).then(r => {
      if (!ativo) return
      if (r.falhou) {
        setErroCarga(r.rede
          ? 'Sem conexão com a internet. Confira o sinal e tente de novo.'
          : 'Não foi possível carregar a ficha. Tente de novo em instantes.')
      }
      setCarregando(false)
    })
    return () => { ativo = false }
  }, [carregar])

  function linhaParaGravar(status) {
    const agora = new Date().toISOString()
    const { notas: n, observacao: obs } = dadosRef.current
    return {
      edicao_id: estande.edicao_id,
      projeto_id: projetoId,
      cadeira_id: cadeira.id,
      preenchido_por: user.id,
      operador_nome: ehSuplente ? cadeira.operador_nome : null,
      ...n,
      observacao: obs.trim() ? obs : null,
      status,
      updated_at: agora,
      ...(status === 'enviada' ? { enviado_em: agora } : {}),
    }
  }

  // Erro do banco ao gravar: recarrega para descobrir o motivo real
  // (edição fechada, ficha já enviada, suplência desativada).
  async function explicarErro(error) {
    if (ehFalhaDeRede(error)) return 'Sem conexão com a internet. Suas notas estão guardadas neste celular. Confira o sinal e tente de novo.'
    if (error.code !== '42501') return mensagemErroBanco(error)
    const r = await carregar({ inicial: false })
    if (r.falhou) return mensagemErroBanco(error)
    if (!r.estande) return 'Seu acesso a esta cadeira não está mais ativo. Procure a Secretaria Executiva.'
    if (r.ficha?.status === 'enviada') return 'Esta ficha já foi enviada e não pode mais ser alterada.'
    if (r.ficha?.status === 'arquivada') return 'Esta ficha foi arquivada pela Secretaria Executiva e não pode mais ser alterada.'
    if (r.estande.avaliacao_exposicao_status !== 'aberta') {
      return `${AVISO_EDICAO[r.estande.avaliacao_exposicao_status] ?? AVISO_EDICAO.fechada}. Suas últimas alterações não foram salvas no sistema.`
    }
    return mensagemErroBanco(error)
  }

  async function salvarRascunho() {
    if (salvandoRef.current) { repetirRef.current = true; return salvandoRef.current }
    if (versaoRef.current === versaoSalvaRef.current) return
    const versao = versaoRef.current
    setSalvamento({ estado: 'salvando', em: null })

    salvandoRef.current = (async () => {
      const { data, error } = await supabase
        .from('avaliacao_exposicao')
        .upsert(linhaParaGravar('rascunho'), { onConflict: 'projeto_id,cadeira_id' })
        .select()
        .single()
      if (error) {
        if (ehFalhaDeRede(error)) {
          setSalvamento({ estado: 'offline', em: null })
        } else {
          setSalvamento({ estado: 'ocioso', em: null })
          setErroSalvar(await explicarErro(error))
        }
        return
      }
      versaoSalvaRef.current = versao
      setFicha(data)
      setErroSalvar(null)
      if (versaoRef.current === versao) {
        apagarRascunhoLocal(cadeira.id, projetoId)
        setSalvamento({ estado: 'salvo', em: data.updated_at })
      }
    })()

    await salvandoRef.current
    salvandoRef.current = null
    if (repetirRef.current) {
      repetirRef.current = false
      return salvarRascunho()
    }
  }
  // Os temporizadores chamam sempre a versão mais recente (com estande e notas atuais).
  useEffect(() => { contextoRef.current.salvarRascunho = salvarRascunho })

  function alterar({ notas: novasNotas, observacao: novaObs }) {
    if (!editavel) return
    const prox = {
      notas: novasNotas ?? dadosRef.current.notas,
      observacao: novaObs ?? dadosRef.current.observacao,
    }
    dadosRef.current = prox
    setNotas(prox.notas)
    setObservacao(prox.observacao)
    versaoRef.current += 1
    gravarRascunhoLocal(cadeira.id, projetoId, prox)
    setSalvamento(s => (s.estado === 'offline' ? s : { estado: 'pendente', em: null }))
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => contextoRef.current.salvarRascunho?.(), ATRASO_RASCUNHO_MS)
  }

  // Sem sinal: tenta de novo quando a conexão voltar e, por garantia, a cada 15 s.
  useEffect(() => {
    if (salvamento.estado !== 'offline') return
    const tentar = () => contextoRef.current.salvarRascunho?.()
    window.addEventListener('online', tentar)
    const intervalo = setInterval(tentar, INTERVALO_REENVIO_MS)
    return () => { window.removeEventListener('online', tentar); clearInterval(intervalo) }
  }, [salvamento.estado])

  // Ao sair da tela com alteração ainda não gravada, grava na hora.
  useEffect(() => () => {
    clearTimeout(timerRef.current)
    if (versaoRef.current !== versaoSalvaRef.current) contextoRef.current.salvarRascunho?.()
  }, [])

  async function enviar() {
    clearTimeout(timerRef.current)
    setEnviando(true)
    setErroSalvar(null)
    if (salvandoRef.current) await salvandoRef.current
    const { error } = await supabase
      .from('avaliacao_exposicao')
      .upsert(linhaParaGravar('enviada'), { onConflict: 'projeto_id,cadeira_id' })
    if (error) {
      setConfirmando(false)
      setEnviando(false)
      setErroSalvar(await explicarErro(error))
      return
    }
    versaoSalvaRef.current = versaoRef.current
    apagarRascunhoLocal(cadeira.id, projetoId)
    navigate('/comite', { replace: true, state: { sucesso: `Avaliação do estande ${numero} enviada com sucesso.` } })
  }

  // ---------------------------------------------------------------- telas

  if (carregando) {
    return <TelaSimples><p className="text-center text-sm text-[var(--dv-texto-secundario)] py-12">Carregando ficha...</p></TelaSimples>
  }

  if (erroCarga) {
    return (
      <TelaSimples>
        <CaixaErro>{erroCarga}</CaixaErro>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-3 w-full min-h-[48px] rounded-[var(--dv-raio-md)] bg-[var(--dv-primaria)] text-white font-semibold"
        >
          Tentar de novo
        </button>
      </TelaSimples>
    )
  }

  if (!estande) {
    return (
      <TelaSimples>
        <div className="rounded-[var(--dv-raio-md)] bg-white border border-[var(--dv-borda)] px-4 py-5 text-center text-sm text-[var(--dv-texto)]">
          Este estande não faz parte da avaliação desta cadeira. Confira o QR Code ou escolha o estande na lista.
        </div>
      </TelaSimples>
    )
  }

  const preenchidos = CRITERIOS.filter(c => notas[c.chave] !== null).length
  const total = CRITERIOS.reduce((soma, c) => soma + (notas[c.chave] ?? 0), 0)
  const enviada = ficha?.status === 'enviada'
  const arquivada = ficha?.status === 'arquivada'

  return (
    <div className="min-h-screen bg-[var(--dv-fundo)]">
      <CabecalhoFicha estande={estande} numero={numero} />

      {travadaPeloTitular ? (
        <main className="max-w-xl mx-auto px-4 py-4">
          <div className="flex items-start gap-3 rounded-[var(--dv-raio-md)] bg-[var(--dv-neutro-fundo)] px-4 py-4 text-sm font-medium text-[var(--dv-neutro)]">
            <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>Este estande já foi avaliado pelo titular desta cadeira</span>
          </div>
          <VoltarParaLista />
        </main>
      ) : arquivada ? (
        <main className="max-w-xl mx-auto px-4 py-4">
          <div className="rounded-[var(--dv-raio-md)] bg-[var(--dv-neutro-fundo)] px-4 py-4 text-sm font-medium text-[var(--dv-neutro)]">
            Esta ficha foi arquivada pela Secretaria Executiva e não pode mais ser alterada.
          </div>
          <VoltarParaLista />
        </main>
      ) : (
        <>
          <main className={`max-w-xl mx-auto px-4 py-4 space-y-3 ${enviada ? 'pb-8' : 'pb-44'}`}>
            {enviada && (
              <div className="flex items-center gap-2">
                <span className="dv-selo dv-selo--sucesso text-sm">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Enviada às {formatarHora(ficha.enviado_em)}
                </span>
              </div>
            )}

            {!enviada && !edicaoAberta && (
              <div role="status" className="rounded-[var(--dv-raio-md)] bg-[var(--dv-atencao-fundo)] px-4 py-3 text-sm font-medium text-[var(--dv-atencao)]">
                {AVISO_EDICAO[statusEdicao] ?? AVISO_EDICAO.fechada}
              </div>
            )}

            {erroSalvar && <CaixaErro>{erroSalvar}</CaixaErro>}

            {CRITERIOS.map(c => (
              <CartaoCriterio
                key={c.chave}
                criterio={c}
                valor={notas[c.chave]}
                somenteLeitura={!editavel}
                aoEscolher={valor => alterar({ notas: { ...dadosRef.current.notas, [c.chave]: valor } })}
              />
            ))}

            <section className="rounded-[var(--dv-raio-md)] bg-white border border-[var(--dv-borda)] p-4">
              <label htmlFor="observacao" className="block text-sm font-semibold text-[var(--dv-marinho)]" style={{ fontFamily: 'var(--dv-fonte-titulo)' }}>
                Observação (opcional)
              </label>
              {editavel ? (
                <>
                  <textarea
                    id="observacao"
                    rows={4}
                    maxLength={LIMITE_OBSERVACAO}
                    value={observacao}
                    onChange={e => alterar({ observacao: e.target.value.slice(0, LIMITE_OBSERVACAO) })}
                    aria-describedby="observacao-contador"
                    className="mt-2 w-full px-3 py-2 border border-[var(--dv-borda)] rounded-[var(--dv-raio-sm)] text-base text-[var(--dv-texto)] focus:outline-none focus:border-[var(--dv-primaria)] focus:ring-2 focus:ring-[var(--dv-primaria-clara)]"
                  />
                  <p id="observacao-contador" className="mt-1 text-right text-xs text-[var(--dv-texto-secundario)]" aria-live="polite">
                    {observacao.length} / {LIMITE_OBSERVACAO}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-[var(--dv-texto)] whitespace-pre-wrap break-words">
                  {observacao.trim() ? observacao : <span className="text-[var(--dv-texto-secundario)]">Sem observação.</span>}
                </p>
              )}
            </section>

            {enviada && (
              <div className="rounded-[var(--dv-raio-md)] bg-white border border-[var(--dv-borda)] px-4 py-3 flex items-center justify-between">
                <span className="text-sm font-medium text-[var(--dv-texto-secundario)]">Total</span>
                <span className="text-xl font-bold text-[var(--dv-marinho)]" style={{ fontFamily: 'var(--dv-fonte-titulo)' }}>
                  {formatarNota(ficha.total ?? total)} <span className="text-sm font-medium text-[var(--dv-texto-secundario)]">/ 10</span>
                </span>
              </div>
            )}

            {enviada && <VoltarParaLista />}
          </main>

          {!enviada && (
            <RodapeFicha
              preenchidos={preenchidos}
              total={total}
              salvamento={salvamento}
              podeEnviar={editavel && preenchidos === CRITERIOS.length && !enviando}
              aoEnviar={() => setConfirmando(true)}
              mostrarSalvamento={editavel}
            />
          )}
        </>
      )}

      {confirmando && (
        <ModalConfirmacao
          enviando={enviando}
          aoCancelar={() => !enviando && setConfirmando(false)}
          aoConfirmar={enviar}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------- partes

function TelaSimples({ children }) {
  return (
    <div className="min-h-screen bg-[var(--dv-fundo)]">
      <header className="bg-[var(--dv-marinho)]">
        <div className="dv-faixa" />
        <div className="max-w-xl mx-auto px-2 py-2">
          <LinkVoltar />
        </div>
      </header>
      <main className="max-w-xl mx-auto px-4 py-4">{children}</main>
    </div>
  )
}

function LinkVoltar() {
  return (
    <Link
      to="/comite"
      className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-sm font-medium text-white hover:underline"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Meus estandes
    </Link>
  )
}

function VoltarParaLista() {
  return (
    <Link
      to="/comite"
      className="mt-4 flex items-center justify-center w-full min-h-[48px] rounded-[var(--dv-raio-md)] border border-[var(--dv-borda)] bg-white text-base font-semibold text-[var(--dv-primaria-texto)]"
    >
      Voltar para meus estandes
    </Link>
  )
}

function CabecalhoFicha({ estande, numero }) {
  return (
    <header className="bg-[var(--dv-marinho)] text-white">
      <div className="dv-faixa" />
      <div className="max-w-xl mx-auto px-4 pt-2 pb-4">
        <div className="-ml-2">
          <LinkVoltar />
        </div>
        <p className="text-xs uppercase tracking-wide text-[var(--dv-texto-suave-escuro)] mt-1">
          Estande {numero} · {estande.instituicao}
        </p>
        <h1 className="text-lg font-semibold text-white leading-snug mt-1 break-words">{estande.titulo}</h1>
        <p className="text-sm text-[var(--dv-texto-suave-escuro)] mt-1">Orientador(a): {estande.orientador_nome}</p>
      </div>
    </header>
  )
}

function CartaoCriterio({ criterio, valor, somenteLeitura, aoEscolher }) {
  const idTitulo = `criterio-${criterio.letra}`
  const escolhida = OPCOES_NOTA.find(o => valor !== null && o.valor === valor)
  return (
    <section role="group" aria-labelledby={idTitulo} className="rounded-[var(--dv-raio-md)] bg-white border border-[var(--dv-borda)] p-4">
      <h2 id={idTitulo} className="text-base font-semibold text-[var(--dv-marinho)] leading-snug">
        {criterio.letra}) {criterio.texto}
      </h2>
      {somenteLeitura ? (
        <p className="mt-2 text-sm text-[var(--dv-texto)]">
          {escolhida
            ? <><strong className="font-semibold">{formatarNota(escolhida.valor)}</strong> · {escolhida.rotulo}</>
            : <span className="text-[var(--dv-texto-secundario)]">Sem nota</span>}
        </p>
      ) : (
        <div className="mt-3 grid gap-1.5">
          {OPCOES_NOTA.map(opcao => {
            const ativa = valor === opcao.valor
            return (
              <button
                key={opcao.valor}
                type="button"
                aria-pressed={ativa}
                onClick={() => aoEscolher(opcao.valor)}
                className={`flex items-center gap-3 w-full min-h-[48px] px-3 rounded-[var(--dv-raio-sm)] border text-left transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--dv-primaria)] focus:ring-offset-1 ${
                  ativa
                    ? 'bg-[var(--dv-primaria)] border-[var(--dv-primaria)] text-[var(--dv-texto-sobre-primaria)]'
                    : 'bg-white border-[var(--dv-borda)] text-[var(--dv-texto)] hover:border-[var(--dv-primaria)] hover:bg-[var(--dv-primaria-clara)]'
                }`}
              >
                <span className="w-9 text-base font-bold tabular-nums">{formatarNota(opcao.valor)}</span>
                <span className="text-sm font-medium">{opcao.rotulo}</span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

function TextoSalvamento({ salvamento }) {
  switch (salvamento.estado) {
    case 'pendente':
    case 'salvando':
      return <span>Salvando rascunho...</span>
    case 'salvo':
      return <span>Rascunho salvo às {formatarHora(salvamento.em)}</span>
    case 'offline':
      return (
        <span className="inline-flex items-center gap-1 text-[var(--dv-atencao)] font-medium">
          <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
          Sem sinal: notas guardadas neste celular
        </span>
      )
    default:
      return null
  }
}

function RodapeFicha({ preenchidos, total, salvamento, podeEnviar, aoEnviar, mostrarSalvamento }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 bg-white border-t border-[var(--dv-borda)] shadow-[var(--dv-sombra-2)]" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="max-w-xl mx-auto px-4 pt-2 pb-3">
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--dv-texto-secundario)] min-h-[20px]" aria-live="polite">
          <span className="font-medium">{preenchidos} de {CRITERIOS.length} critérios</span>
          {mostrarSalvamento && <TextoSalvamento salvamento={salvamento} />}
        </div>
        <div className="mt-2 flex items-center gap-3">
          <div className="shrink-0">
            <span className="block text-xs text-[var(--dv-texto-secundario)]">Total</span>
            <span className="text-xl font-bold text-[var(--dv-marinho)] tabular-nums" style={{ fontFamily: 'var(--dv-fonte-titulo)' }}>
              {formatarNota(total)} <span className="text-sm font-medium text-[var(--dv-texto-secundario)]">/ 10</span>
            </span>
          </div>
          <button
            type="button"
            onClick={aoEnviar}
            disabled={!podeEnviar}
            className="flex-1 min-h-[52px] px-4 rounded-[var(--dv-raio-md)] bg-[var(--dv-primaria)] text-[var(--dv-texto-sobre-primaria)] text-base font-semibold hover:bg-[var(--dv-primaria-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Enviar avaliação
          </button>
        </div>
      </div>
    </div>
  )
}

function ModalConfirmacao({ enviando, aoCancelar, aoConfirmar }) {
  const confirmarRef = useRef(null)
  const cancelarRef = useRef(aoCancelar)
  useEffect(() => { cancelarRef.current = aoCancelar })

  useEffect(() => {
    confirmarRef.current?.focus()
    const aoTeclar = (e) => { if (e.key === 'Escape') cancelarRef.current() }
    document.addEventListener('keydown', aoTeclar)
    return () => document.removeEventListener('keydown', aoTeclar)
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="absolute inset-0 bg-[var(--dv-marinho)] opacity-60" onClick={aoCancelar} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-envio-titulo"
        aria-describedby="modal-envio-texto"
        className="relative w-full max-w-sm rounded-[var(--dv-raio-lg)] bg-white p-5 shadow-xl"
      >
        <h2 id="modal-envio-titulo" className="text-lg font-semibold text-[var(--dv-marinho)]">Enviar avaliação</h2>
        <p id="modal-envio-texto" className="mt-2 text-sm text-[var(--dv-texto)]">
          Depois de enviada, a ficha não pode mais ser alterada. Confirmar envio?
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={aoCancelar}
            disabled={enviando}
            className="min-h-[48px] rounded-[var(--dv-raio-md)] border border-[var(--dv-borda)] bg-white text-base font-semibold text-[var(--dv-texto)] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            ref={confirmarRef}
            type="button"
            onClick={aoConfirmar}
            disabled={enviando}
            className="min-h-[48px] rounded-[var(--dv-raio-md)] bg-[var(--dv-primaria)] text-[var(--dv-texto-sobre-primaria)] text-base font-semibold hover:bg-[var(--dv-primaria-hover)] disabled:opacity-50"
          >
            {enviando ? 'Enviando...' : 'Confirmar envio'}
          </button>
        </div>
      </div>
    </div>
  )
}
