import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CheckCircle2, ChevronRight, Lock, QrCode } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useComite } from '@/contexts/ComiteContext'
import { AVISO_EDICAO, numeroEstande } from '@/lib/avaliacaoExposicao'
import { CaixaErro } from './LoginComite'

// Situação de cada estande para quem está logado.
function situacaoDoEstande(ficha, cadeira, ehSuplente) {
  if (!ficha || ficha.status === 'arquivada') return 'pendente'
  if (ficha.status === 'enviada') {
    return ehSuplente && ficha.preenchido_por === cadeira.titular_user_id ? 'pelo_titular' : 'avaliado'
  }
  return 'em_andamento'
}

const SELOS = {
  avaliado: { classe: 'dv-selo--sucesso', texto: 'Avaliado' },
  pelo_titular: { classe: 'dv-selo--neutro', texto: 'Pelo titular' },
  em_andamento: { classe: 'dv-selo--info', texto: 'Em andamento' },
  pendente: { classe: 'dv-selo--atencao', texto: 'Pendente' },
}

export function MeusEstandes() {
  const { cadeira, ehSuplente, logout } = useComite()
  const navigate = useNavigate()
  const location = useLocation()

  const [estandes, setEstandes] = useState([])
  const [fichas, setFichas] = useState({})
  const [statusEdicao, setStatusEdicao] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(null)
  const [mostrarQr, setMostrarQr] = useState(false)
  const [sucesso] = useState(location.state?.sucesso ?? null)

  // Limpa a mensagem de sucesso do histórico (não reaparece ao recarregar).
  useEffect(() => {
    if (location.state?.sucesso) navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])

  const carregar = useCallback(async () => {
    setErro(null)
    const [resEstandes, resFichas] = await Promise.all([
      supabase.rpc('listar_estandes_comite'),
      supabase
        .from('avaliacao_exposicao')
        .select('id, projeto_id, status, preenchido_por, enviado_em')
        .eq('cadeira_id', cadeira.id),
    ])
    if (resEstandes.error || resFichas.error) {
      setErro('Não foi possível carregar os estandes. Confira a internet e toque em "Tentar de novo".')
      setCarregando(false)
      return
    }
    const lista = resEstandes.data ?? []
    setEstandes(lista)
    setFichas(Object.fromEntries((resFichas.data ?? []).map(f => [f.projeto_id, f])))

    if (lista.length > 0) {
      setStatusEdicao(lista[0].avaliacao_exposicao_status)
    } else {
      const { data: edicao } = await supabase
        .from('edicao')
        .select('avaliacao_exposicao_status')
        .eq('id', cadeira.edicao_id)
        .maybeSingle()
      setStatusEdicao(edicao?.avaliacao_exposicao_status ?? null)
    }
    setCarregando(false)
  }, [cadeira.id, cadeira.edicao_id])

  useEffect(() => { carregar() }, [carregar])

  const situacoes = estandes.map(e => situacaoDoEstande(fichas[e.projeto_id], cadeira, ehSuplente))
  const concluidos = situacoes.filter(s => s === 'avaliado' || s === 'pelo_titular').length
  const total = estandes.length
  const avisoEdicao = statusEdicao && statusEdicao !== 'aberta' ? (AVISO_EDICAO[statusEdicao] ?? AVISO_EDICAO.fechada) : null

  async function sair() {
    await logout()
    navigate('/comite/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-[var(--dv-fundo)]">
      <header className="bg-[var(--dv-marinho)] text-white">
        <div className="dv-faixa" />
        <div className="max-w-xl mx-auto px-4 pt-4 pb-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wide text-[var(--dv-texto-suave-escuro)]">Comitê Avaliador · Meus estandes</p>
              <h1 className="text-lg font-semibold text-white mt-1 break-words">Cadeira: {cadeira.titular_nome}</h1>
              {ehSuplente && (
                <p className="text-sm text-[var(--dv-texto-suave-escuro)] mt-0.5 break-words">
                  {cadeira.suplente_usuario} · em uso por {cadeira.operador_nome}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={sair}
              className="shrink-0 min-h-[44px] px-3 rounded-[var(--dv-raio-md)] text-sm font-medium text-white border border-white/30 hover:bg-[var(--dv-marinho-escuro)]"
            >
              Sair
            </button>
          </div>

          {!carregando && total > 0 && (
            <div className="mt-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">{concluidos} de {total} estandes</span>
              </div>
              <div
                className="mt-1.5 h-2.5 rounded-full bg-[var(--dv-marinho-menu-ativo)] overflow-hidden"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={concluidos}
                aria-label={`${concluidos} de ${total} estandes`}
              >
                <div className="h-full bg-[var(--dv-acento-verde)] transition-all" style={{ width: `${(concluidos / total) * 100}%` }} />
              </div>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 py-4 space-y-4">
        {sucesso && (
          <div role="status" className="flex items-start gap-2 rounded-[var(--dv-raio-md)] bg-[var(--dv-sucesso-fundo)] px-4 py-3 text-sm font-medium text-[var(--dv-sucesso)]">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{sucesso}</span>
          </div>
        )}

        {avisoEdicao && (
          <div role="status" className="rounded-[var(--dv-raio-md)] bg-[var(--dv-atencao-fundo)] px-4 py-3 text-sm font-medium text-[var(--dv-atencao)]">
            {avisoEdicao}
          </div>
        )}

        <div>
          <button
            type="button"
            onClick={() => setMostrarQr(v => !v)}
            aria-expanded={mostrarQr}
            aria-controls="instrucao-qr"
            className="w-full min-h-[64px] flex items-center justify-center gap-3 rounded-[var(--dv-raio-md)] bg-[var(--dv-primaria)] text-[var(--dv-texto-sobre-primaria)] text-lg font-semibold shadow-[var(--dv-sombra-2)] hover:bg-[var(--dv-primaria-hover)]"
          >
            <QrCode className="h-7 w-7" aria-hidden="true" />
            Ler QR Code do estande
          </button>
          {mostrarQr && (
            <div id="instrucao-qr" className="mt-2 rounded-[var(--dv-raio-md)] bg-white border border-[var(--dv-borda)] px-4 py-3 text-sm text-[var(--dv-texto)] space-y-2">
              <p className="font-semibold text-[var(--dv-marinho)]">Como ler o QR Code</p>
              <ol className="list-decimal pl-5 space-y-1">
                <li>Abra o aplicativo de câmera do seu celular.</li>
                <li>Aponte para o QR Code afixado no estande.</li>
                <li>Toque no link que aparecer na tela.</li>
              </ol>
              <p className="text-[var(--dv-texto-secundario)]">
                A ficha do estande abre direto, já com seu acesso. Se preferir, toque no estande na lista abaixo.
              </p>
            </div>
          )}
        </div>

        {erro && (
          <div className="space-y-2">
            <CaixaErro>{erro}</CaixaErro>
            <button
              type="button"
              onClick={() => { setCarregando(true); carregar() }}
              className="w-full min-h-[44px] rounded-[var(--dv-raio-md)] border border-[var(--dv-borda)] bg-white text-sm font-semibold text-[var(--dv-primaria-texto)]"
            >
              Tentar de novo
            </button>
          </div>
        )}

        {carregando ? (
          <p className="text-center text-sm text-[var(--dv-texto-secundario)] py-8">Carregando estandes...</p>
        ) : !erro && total === 0 ? (
          <p className="text-center text-sm text-[var(--dv-texto-secundario)] py-8">Nenhum estande para avaliar nesta edição.</p>
        ) : (
          <ul className="space-y-2" aria-label="Estandes">
            {estandes.map((e, i) => {
              const situacao = situacoes[i]
              const selo = SELOS[situacao]
              const numero = numeroEstande(e.codigo_inscricao, i)
              const conteudo = (
                <>
                  <span className="shrink-0 flex items-center justify-center h-11 w-11 rounded-full bg-[var(--dv-marinho-claro)] text-base font-bold text-[var(--dv-marinho)]" style={{ fontFamily: 'var(--dv-fonte-titulo)' }}>
                    {numero}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-[var(--dv-texto)] leading-snug line-clamp-3">{e.titulo}</span>
                    <span className="block text-xs text-[var(--dv-texto-secundario)] mt-0.5">{e.orientador_nome}</span>
                    <span className={`dv-selo ${selo.classe} mt-1.5`}>
                      {situacao === 'pelo_titular' && <Lock className="h-3 w-3" aria-hidden="true" />}
                      {selo.texto}
                    </span>
                  </span>
                </>
              )
              const base = 'flex items-start gap-3 rounded-[var(--dv-raio-md)] bg-white border border-[var(--dv-borda)] px-3 py-3 min-h-[64px]'
              return (
                <li key={e.projeto_id}>
                  {situacao === 'pelo_titular' ? (
                    <div className={`${base} opacity-80`} aria-label={`Estande ${numero}: já avaliado pelo titular`}>
                      {conteudo}
                    </div>
                  ) : (
                    <Link
                      to={`/comite/estande/${e.projeto_id}`}
                      className={`${base} hover:border-[var(--dv-primaria)] focus:outline-none focus:ring-2 focus:ring-[var(--dv-primaria)]`}
                    >
                      {conteudo}
                      <ChevronRight className="h-5 w-5 shrink-0 self-center text-[var(--dv-texto-desativado)]" aria-hidden="true" />
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </main>
    </div>
  )
}
