import { useState, useEffect, useMemo, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronDown, DollarSign, FileCheck2, FileSignature, ClipboardCheck, Settings2,
  CheckCircle2, Clock, AlertTriangle, Download, Loader2, ExternalLink, IdCard,
} from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAdmin } from '@/contexts/AdminContext'
import { pagamentoService } from '@/lib/db'
import { buscarDadosRelatorioFinanceiro, exportarPDFFinanceiro, exportarExcelFinanceiro } from '@/lib/relatorioFinanceiro'
import { exportarFichaCadastralPDF } from '@/lib/fichaCadastralPdf'
import { listarCiclos, statusRelatorioNoCiclo, relatorioDoProjeto, autorDoRelatorio } from '@/lib/relatorioMensal'
import { gerarPDFRelatorioMensal } from '@/lib/relatorioMensalPdf'
import { computarRanking, CONSENSO_VARIANT } from '@/lib/classificacaoRanking'
import {
  CATEGORIAS_COLUNAS, CATEGORIAS_COLUNAS_RELACAO,
  buscarDadosRelatorioPersonalizado, buscarDadosRelatorioPorPessoa,
  exportarPDFPersonalizado, exportarExcelPersonalizado, exportarWordPersonalizado,
} from '@/lib/relatorioPersonalizado'

const STATUS_INFO = {
  enviado: { label: 'Enviado', variant: 'success' },
  enviado_atrasado: { label: 'Enviado (atraso)', variant: 'warning' },
  atrasado: { label: 'Atrasado', variant: 'destructive' },
  pendente: { label: 'Pendente', variant: 'secondary' },
}

function fmtMoeda(val) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val ?? 0)
}

function LoadingInline() {
  return <p className="text-sm text-muted-foreground py-4 text-center">Carregando...</p>
}

function ErroInline({ msg }) {
  if (!msg) return null
  return <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">{msg}</div>
}

function MiniStat({ icon: Icon, label, value, tone = 'slate' }) {
  const toneIcon = {
    slate: 'text-foreground',
    green: 'text-green-600',
    amber: 'text-amber-600',
    red: 'text-red-600',
  }[tone]
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex items-center gap-1.5 mb-1">
        {Icon && <Icon className={`w-3.5 h-3.5 ${toneIcon}`} />}
        <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">{label}</p>
      </div>
      <p className="text-lg font-bold text-foreground">{value}</p>
    </div>
  )
}

function VerTelaCompleta({ to, children }) {
  return (
    <Link to={to} className="text-xs text-primary hover:underline inline-flex items-center gap-1">
      {children} <ExternalLink className="w-3 h-3" />
    </Link>
  )
}

// ── Card expansível genérico (mesmo padrão visual dos grupos de Bolsistas) ──
function RelatorioCard({ icon: Icon, iconBg, iconColor, title, headerRight, expanded, onToggle, children }) {
  return (
    <Card className="overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between gap-4 px-4 py-3.5 text-left hover:bg-muted/40 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className={`flex items-center justify-center w-9 h-9 rounded-full ${iconBg} shrink-0`}>
            <Icon className={`w-5 h-5 ${iconColor}`} />
          </div>
          <p className="font-medium text-sm text-foreground truncate">{title}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {headerRight}
          <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </div>
      </button>
      {children != null && (
        <div className={expanded ? 'border-t border-border px-4 py-4 space-y-4' : 'hidden'}>
          {children}
        </div>
      )}
    </Card>
  )
}

// ── Orientadores da situação atual ──────────────────────────────────────────
// Para seletores: o orientador de um projeto é projeto.orientador_id; quem
// foi substituído (status 'substituido') não entra. Cada item traz os ids
// dos projetos que a pessoa orienta hoje, para filtrar dados do grupo pelo
// projeto (e não pelo orientador gravado em bolsista/pagamento).
async function buscarOrientadoresAtuais(edicaoId) {
  let query = supabase
    .from('projeto')
    .select('id, orientador:orientador_id(id, nome_completo, status)')
    .eq('status', 'selecionado')
  if (edicaoId) query = query.eq('edicao_id', edicaoId)
  const { data, error } = await query
  if (error) throw error
  const porId = new Map()
  for (const p of data ?? []) {
    const o = p.orientador
    if (!o || o.status === 'substituido') continue
    const item = porId.get(o.id) ?? { id: o.id, nome_completo: o.nome_completo, projetoIds: [] }
    item.projetoIds.push(p.id)
    porId.set(o.id, item)
  }
  return [...porId.values()].sort((a, b) => (a.nome_completo ?? '').localeCompare(b.nome_completo ?? '', 'pt-BR'))
}

// ── Card 1 — Financeiro ──────────────────────────────────────────────────────
function FinanceiroBody({ ano, edicaoId }) {
  const [orientadores, setOrientadores] = useState([])
  const [pagamentos, setPagamentos] = useState([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState(null)
  const [orientadorId, setOrientadorId] = useState('')
  const [periodo, setPeriodo] = useState('')
  const [exportando, setExportando] = useState(null)

  useEffect(() => {
    Promise.all([
      buscarOrientadoresAtuais(edicaoId),
      pagamentoService.list(),
    ]).then(([oData, pRes]) => {
      setOrientadores(oData)
      setPagamentos(pRes.data ?? [])
    }).catch(() => setErro('Não foi possível carregar os dados financeiros.'))
      .finally(() => setLoading(false))
  }, [edicaoId])

  // Filtro por grupo = pelo PROJETO da parcela (bolsista → projeto; parcela
  // de orientador → contrato → projeto). Assim o grupo de quem assumiu por
  // substituição inclui o histórico do projeto, cada parcela no nome de quem
  // a recebeu.
  const projetosDoOrientadorSelecionado = useMemo(
    () => new Set(orientadores.find(o => o.id === orientadorId)?.projetoIds ?? []),
    [orientadores, orientadorId],
  )

  const periodos = useMemo(
    () => [...new Set(pagamentos.map(p => p.mes_referencia).filter(Boolean))].sort(),
    [pagamentos],
  )

  const pagamentosFiltrados = useMemo(() => pagamentos.filter(p => {
    if (orientadorId && !projetosDoOrientadorSelecionado.has(p.bolsista?.projeto_id ?? p.contrato?.projeto_id)) return false
    if (periodo && p.mes_referencia !== periodo) return false
    return true
  }), [pagamentos, orientadorId, periodo, projetosDoOrientadorSelecionado])

  const totalPago = pagamentosFiltrados.filter(p => p.status === 'pago').reduce((s, p) => s + Number(p.valor ?? 0), 0)
  const totalPendente = pagamentosFiltrados.filter(p => ['pendente', 'agendado'].includes(p.status)).reduce((s, p) => s + Number(p.valor ?? 0), 0)

  async function handleExportar(formato) {
    setExportando(formato)
    setErro(null)
    try {
      const orientadorIds = orientadorId ? [orientadorId] : null
      const linhas = await buscarDadosRelatorioFinanceiro(ano, orientadorIds)
      if (!linhas.length) { setErro('Nenhum bolsista ativo encontrado para gerar o relatório.'); return }
      if (formato === 'excel') exportarExcelFinanceiro(linhas, ano)
      else exportarPDFFinanceiro(linhas, ano)
    } catch {
      setErro('Não foi possível gerar o relatório financeiro.')
    } finally {
      setExportando(null)
    }
  }

  if (loading) return <LoadingInline />

  return (
    <>
      <ErroInline msg={erro} />
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={orientadorId}
          onChange={e => setOrientadorId(e.target.value)}
          className="border border-border rounded-md px-3 py-1.5 text-sm bg-background"
        >
          <option value="">Todos os orientadores</option>
          {orientadores.map(o => <option key={o.id} value={o.id}>{o.nome_completo}</option>)}
        </select>
        <select
          value={periodo}
          onChange={e => setPeriodo(e.target.value)}
          className="border border-border rounded-md px-3 py-1.5 text-sm bg-background"
        >
          <option value="">Todos os períodos</option>
          {periodos.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={!!exportando} onClick={() => handleExportar('pdf')}>
            {exportando === 'pdf' ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
            Exportar PDF
          </Button>
          <Button variant="outline" size="sm" disabled={!!exportando} onClick={() => handleExportar('excel')}>
            {exportando === 'excel' ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
            Exportar Excel
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <MiniStat label="Total pago" value={fmtMoeda(totalPago)} />
        <MiniStat label="A pagar / pendente" value={fmtMoeda(totalPendente)} />
      </div>
      <p className="text-[11px] text-muted-foreground">
        Totais calculados sobre os pagamentos cadastrados na tela Financeiro. A exportação em PDF/Excel traz os dados cadastrais completos dos bolsistas para a Gerência Financeira.
      </p>
      <VerTelaCompleta to={`/admin/pibic-jr/${ano}/m2`}>Abrir relatório completo (Superpainel M2)</VerTelaCompleta>
    </>
  )
}

// ── Card 2 — Relatório Mensal (Obrigações do Orientador) ────────────────────
function RelatorioMensalBody({ edicaoId, ciclosIniciais }) {
  const [ciclos, setCiclos] = useState(ciclosIniciais ?? null)
  const [cicloId, setCicloId] = useState(null)
  const [orientadores, setOrientadores] = useState([])
  const [relatorios, setRelatorios] = useState([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState(null)
  const [exportandoLote, setExportandoLote] = useState(false)

  useEffect(() => {
    if (!edicaoId) return
    async function boot() {
      let lista = ciclos
      if (!lista) {
        lista = await listarCiclos(edicaoId)
        setCiclos(lista)
      }
      const hoje = new Date().toISOString().slice(0, 10)
      const vigente = lista.find(c => hoje >= c.data_abertura && hoje <= c.data_fechamento)
        ?? [...lista].reverse().find(c => hoje >= c.data_abertura)
        ?? lista[0]
      setCicloId(vigente?.id ?? null)
    }
    boot().catch(() => setErro('Erro ao carregar os ciclos do relatório mensal.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edicaoId])

  async function carregarStatus() {
    setLoading(true)
    try {
      const [pRes, rRes] = await Promise.all([
        supabase
          .from('projeto')
          .select('id, titulo, orientador:orientador_id(id, nome_completo, codigo_orientador)')
          .eq('edicao_id', edicaoId)
          .eq('status', 'selecionado'),
        supabase.from('relatorio_mensal').select('*, autor:orientador_id(id, nome_completo, codigo_orientador)').eq('ciclo_id', cicloId),
      ])
      setOrientadores((pRes.data ?? []).filter(p => p.orientador).map(p => ({ ...p.orientador, projeto: p.titulo, projetoId: p.id })))
      setRelatorios(rRes.data ?? [])
    } catch {
      setErro('Erro ao carregar o status dos relatórios.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!cicloId || !edicaoId) return
    carregarStatus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cicloId, edicaoId])

  const cicloSelecionado = (ciclos ?? []).find(c => c.id === cicloId) ?? null

  const linhas = useMemo(() => {
    if (!cicloSelecionado) return []
    // Relatório do ciclo pelo PROJETO; o PDF sai no nome de quem o fez.
    return orientadores.map(o => {
      const relatorio = relatorioDoProjeto(relatorios, o.projetoId)
      return { orientador: o, relatorio, status: statusRelatorioNoCiclo(cicloSelecionado, relatorio), autor: autorDoRelatorio(relatorio, o) }
    })
  }, [orientadores, relatorios, cicloSelecionado])

  const resumo = useMemo(() => ({
    enviados: linhas.filter(l => l.status === 'enviado' || l.status === 'enviado_atrasado').length,
    pendentes: linhas.filter(l => l.status === 'pendente').length,
    atrasados: linhas.filter(l => l.status === 'atrasado').length,
  }), [linhas])

  async function handleExportarTodos() {
    const enviados = linhas.filter(l => l.relatorio?.status === 'enviado')
    if (!enviados.length || !cicloSelecionado) return
    setExportandoLote(true)
    try {
      const idsBolsistas = [...new Set(enviados.flatMap(l => (l.relatorio.frequencia_bolsistas ?? []).map(f => f.bolsista_id)))]
      let nomes = {}
      if (idsBolsistas.length) {
        const { data } = await supabase.from('bolsista').select('id, nome_completo').in('id', idsBolsistas)
        nomes = Object.fromEntries((data ?? []).map(b => [b.id, b.nome_completo]))
      }
      for (const l of enviados) {
        await gerarPDFRelatorioMensal({
          relatorio: l.relatorio,
          ciclo: cicloSelecionado,
          orientador: l.autor,
          projetoTitulo: l.orientador?.projeto,
          nomesBolsistas: nomes,
        })
        await new Promise(resolve => setTimeout(resolve, 350))
      }
    } catch {
      setErro('Não foi possível exportar os relatórios em lote.')
    } finally {
      setExportandoLote(false)
    }
  }

  if (!edicaoId || !ciclos) return <LoadingInline />

  return (
    <>
      <ErroInline msg={erro} />
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={cicloId ?? ''}
          onChange={e => setCicloId(Number(e.target.value))}
          className="border border-border rounded-md px-3 py-1.5 text-sm bg-background"
        >
          {ciclos.map(c => <option key={c.id} value={c.id}>Ciclo {c.numero_ciclo} — {c.mes_referencia}</option>)}
        </select>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={exportandoLote || resumo.enviados === 0}
          onClick={handleExportarTodos}
        >
          {exportandoLote ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
          {exportandoLote ? 'Exportando...' : `Exportar todos enviados (${resumo.enviados})`}
        </Button>
      </div>
      {loading ? <LoadingInline /> : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <MiniStat icon={CheckCircle2} label="Enviados" value={resumo.enviados} tone="green" />
            <MiniStat icon={Clock} label="Pendentes" value={resumo.pendentes} tone="amber" />
            <MiniStat icon={AlertTriangle} label="Atrasados" value={resumo.atrasados} tone="red" />
          </div>
          <div className="border border-border rounded-lg overflow-hidden divide-y divide-border">
            {linhas.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground text-center">Nenhum orientador com projeto selecionado nesta edição.</p>}
            {linhas.map(({ orientador, status }) => (
              <div key={orientador.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="truncate">{orientador.nome_completo}</span>
                <Badge variant={STATUS_INFO[status].variant} className="text-xs shrink-0">{STATUS_INFO[status].label}</Badge>
              </div>
            ))}
          </div>
        </>
      )}
      <VerTelaCompleta to="/admin/relatorios-mensais">Abrir tela completa</VerTelaCompleta>
    </>
  )
}// ── Card 3 — Contratos ───────────────────────────────────────────────────────
function ContratosBody({ orientadores, ano }) {
  if (!orientadores) return <LoadingInline />
  return (
    <>
      <div className="border border-border rounded-lg overflow-hidden divide-y divide-border">
        {orientadores.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground text-center">Nenhum orientador ativo nesta edição.</p>}
        {orientadores.map(o => (
          <div key={o.chave ?? o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0">
              <span className="block truncate">{o.nome_completo}</span>
              {o.assinadoPor && (
                <span className="block text-xs text-amber-700 truncate">Contrato assinado por {o.assinadoPor} (substituído(a))</span>
              )}
            </span>
            {o.contrato_url ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-green-700 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" /> Emitido
              </span>
            ) : (
              <span className="text-xs text-muted-foreground shrink-0">Pendente</span>
            )}
          </div>
        ))}
      </div>
      <VerTelaCompleta to={`/admin/pibic-jr/${ano}/m2/contratos`}>Abrir painel de contratos</VerTelaCompleta>
    </>
  )
}

// ── Card 4 — Avaliação ───────────────────────────────────────────────────────
function AvaliacaoBody({ edicaoId, statusTallyInicial }) {
  const [statusTally, setStatusTally] = useState(statusTallyInicial ?? null)
  const [ranking, setRanking] = useState(null)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState(null)

  useEffect(() => {
    if (!edicaoId) return
    async function carregar() {
      setLoading(true)
      setErro(null)
      try {
        const { data: projetos, error: ep } = await supabase
          .from('projeto').select('id, titulo, area_conhecimento').eq('edicao_id', edicaoId)
        if (ep) throw ep
        const projetoIds = (projetos ?? []).map(p => p.id)

        if (!statusTally) {
          const { data: avals, error: ea } = await supabase.from('avaliacao').select('status').in('projeto_id', projetoIds.length ? projetoIds : [-1])
          if (ea) throw ea
          const tally = { pendente: 0, em_andamento: 0, concluida: 0, recurso: 0 }
          ;(avals ?? []).forEach(a => { if (tally[a.status] !== undefined) tally[a.status]++ })
          setStatusTally(tally)
        }

        if (!projetoIds.length) { setRanking([]); return }

        const { data: criterios, error: ec } = await supabase
          .from('criterio_avaliacao').select('id, codigo, nome, nota_maxima, ordem').eq('edicao_id', edicaoId).order('ordem', { ascending: true })
        if (ec) throw ec

        const { data: avaliacoesConcluidas, error: eac } = await supabase
          .from('avaliacao')
          .select(`id, recomendacao_final, projeto_id, notas_criterio:avaliacao_criterio ( nota, criterio:criterio_id ( id, codigo ) )`)
          .eq('status', 'concluida')
          .in('projeto_id', projetoIds)
        if (eac) throw eac

        setRanking(avaliacoesConcluidas?.length ? computarRanking(projetos, avaliacoesConcluidas, criterios ?? []) : [])
      } catch {
        setErro('Erro ao carregar o resumo de avaliação.')
      } finally {
        setLoading(false)
      }
    }
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edicaoId])

  if (!edicaoId || loading || !statusTally || ranking === null) return <LoadingInline />

  const porConsenso = ranking.reduce((acc, r) => { acc[r.consenso] = (acc[r.consenso] ?? 0) + 1; return acc }, {})

  return (
    <>
      <ErroInline msg={erro} />
      <div className="grid grid-cols-4 gap-3">
        <MiniStat label="Pendentes" value={statusTally.pendente} />
        <MiniStat label="Em andamento" value={statusTally.em_andamento} />
        <MiniStat icon={CheckCircle2} label="Concluídas" value={statusTally.concluida} tone="green" />
        <MiniStat icon={AlertTriangle} label="Em recurso" value={statusTally.recurso} tone="red" />
      </div>
      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
          Classificação — {ranking.length} projeto(s) avaliado(s)
        </p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(porConsenso).map(([consenso, n]) => (
            <Badge key={consenso} variant={CONSENSO_VARIANT[consenso] ?? 'secondary'} className="text-xs">{n} {consenso}</Badge>
          ))}
          {ranking.length === 0 && <span className="text-xs text-muted-foreground">Nenhuma avaliação concluída ainda.</span>}
        </div>
      </div>
      <div className="flex gap-4">
        <VerTelaCompleta to="/avaliacoes">Abrir Avaliações</VerTelaCompleta>
        <VerTelaCompleta to="/classificacao">Abrir Classificação</VerTelaCompleta>
      </div>
    </>
  )
}

// ── Card 5 — Relatório Personalizado ─────────────────────────────────────────

function defaultSelecionadas(categorias) {
  const s = new Set()
  categorias.forEach(cat => cat.campos.forEach(c => { if (c.default) s.add(c.key) }))
  return s
}

function RelatorioPersonalizadoBody({ ano, edicaoId }) {
  // 'pessoa' (padrão) → relação do grupo (orientador + titulares + voluntários),
  // 1 linha por pessoa com CPF ao lado do nome — pronta para uso em CND na PMV.
  // 'orientador' → 1 linha por orientador, com nomes/CPFs dos bolsistas agrupados
  // numa mesma célula (útil para outras planilhas, não para consulta de CND).
  const [modo, setModo] = useState('pessoa')
  const [linhasOrientador, setLinhasOrientador] = useState(null)
  const [linhasPessoa, setLinhasPessoa] = useState(null)
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState(null)
  const [exportando, setExportando] = useState(null)
  const [selecionadas, setSelecionadas] = useState(() => defaultSelecionadas(CATEGORIAS_COLUNAS_RELACAO))

  useEffect(() => {
    Promise.all([
      buscarDadosRelatorioPersonalizado(edicaoId),
      buscarDadosRelatorioPorPessoa(edicaoId),
    ])
      .then(([porOrientador, porPessoa]) => {
        setLinhasOrientador(porOrientador)
        setLinhasPessoa(porPessoa)
      })
      .catch(() => setErro('Não foi possível carregar os dados do relatório.'))
      .finally(() => setLoading(false))
  }, [edicaoId])

  const categorias = modo === 'pessoa' ? CATEGORIAS_COLUNAS_RELACAO : CATEGORIAS_COLUNAS
  const linhas = modo === 'pessoa' ? linhasPessoa : linhasOrientador

  function trocarModo(novoModo) {
    if (novoModo === modo) return
    setModo(novoModo)
    setSelecionadas(defaultSelecionadas(novoModo === 'pessoa' ? CATEGORIAS_COLUNAS_RELACAO : CATEGORIAS_COLUNAS))
  }

  function toggleCampo(key) {
    setSelecionadas(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const colunasSelecionadas = useMemo(
    () => categorias.flatMap(cat => cat.campos).filter(c => selecionadas.has(c.key)),
    [categorias, selecionadas],
  )

  async function handleExportar(formato) {
    if (!linhas || !colunasSelecionadas.length) return
    setExportando(formato)
    setErro(null)
    try {
      if (formato === 'pdf') exportarPDFPersonalizado(linhas, colunasSelecionadas, ano)
      else if (formato === 'excel') exportarExcelPersonalizado(linhas, colunasSelecionadas, ano)
      else await exportarWordPersonalizado(linhas, colunasSelecionadas, ano)
    } catch {
      setErro('Não foi possível gerar o relatório personalizado.')
    } finally {
      setExportando(null)
    }
  }

  if (loading) return <LoadingInline />

  return (
    <>
      <ErroInline msg={erro} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={modo === 'pessoa' ? 'default' : 'outline'}
          size="sm"
          onClick={() => trocarModo('pessoa')}
        >
          Relação de bolsistas (por grupo)
        </Button>
        <Button
          type="button"
          variant={modo === 'orientador' ? 'default' : 'outline'}
          size="sm"
          onClick={() => trocarModo('orientador')}
        >
          Por orientador
        </Button>
      </div>
      {modo === 'pessoa' && (
        <p className="text-[11px] text-muted-foreground -mt-1">
          Uma linha por pessoa (orientador + bolsistas do grupo) com o CPF já sem pontos/traço — pronto para colar no sistema de CND da PMV.
        </p>
      )}
      <div className="space-y-3">
        {categorias.map(cat => (
          <div key={cat.categoria}>
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide mb-1.5">{cat.categoria}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {cat.campos.map(c => (
                <label key={c.key} className="flex items-center gap-1.5 text-sm cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={selecionadas.has(c.key)}
                    onChange={() => toggleCampo(c.key)}
                    className="rounded border-border"
                  />
                  {c.label}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Prévia: {colunasSelecionadas.length} coluna{colunasSelecionadas.length === 1 ? '' : 's'} selecionada{colunasSelecionadas.length === 1 ? '' : 's'} · {linhas?.length ?? 0} {modo === 'pessoa' ? 'pessoa(s) na relação' : 'orientador(es)'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={!!exportando || !colunasSelecionadas.length} onClick={() => handleExportar('pdf')}>
          {exportando === 'pdf' ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
          Exportar PDF
        </Button>
        <Button variant="outline" size="sm" disabled={!!exportando || !colunasSelecionadas.length} onClick={() => handleExportar('excel')}>
          {exportando === 'excel' ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
          Exportar Excel
        </Button>
        <Button variant="outline" size="sm" disabled={!!exportando || !colunasSelecionadas.length} onClick={() => handleExportar('word')}>
          {exportando === 'word' ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
          Exportar Word
        </Button>
      </div>
    </>
  )
}// ── Card 6 — Ficha Cadastral Individual (Bolsistas) ──────────────────────────
// Um único PDF, uma página completa por bolsista do grupo selecionado
// (titulares + voluntários), pronto para destacar e anexar ao processo
// físico enviado à Gerência Financeira (abertura de conta/cadastramento).
function FichaCadastralBody({ ano, edicaoId }) {
  const [orientadores, setOrientadores] = useState([])
  const [orientadorId, setOrientadorId] = useState('')
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState(null)
  const [exportando, setExportando] = useState(false)

  // Só orientadores atuais (projeto selecionado da edição, sem substituídos).
  useEffect(() => {
    buscarOrientadoresAtuais(edicaoId)
      .then(setOrientadores)
      .catch(() => setErro('Não foi possível carregar os orientadores.'))
      .finally(() => setLoading(false))
  }, [edicaoId])

  async function handleExportar() {
    if (!orientadorId) return
    setExportando(true)
    setErro(null)
    try {
      const linhas = await buscarDadosRelatorioFinanceiro(ano, [orientadorId])
      if (!linhas.length) { setErro('Nenhum bolsista ativo encontrado para este orientador.'); return }
      // Agora busca e converte as imagens dos documentos (pode levar alguns
      // segundos a mais, principalmente quando há documentos em PDF) — por
      // isso é aguardada, mantendo o botão em "Gerando..." até o fim.
      await exportarFichaCadastralPDF(linhas, ano)
    } catch {
      setErro('Não foi possível gerar a ficha cadastral.')
    } finally {
      setExportando(false)
    }
  }

  if (loading) return <LoadingInline />

  return (
    <>
      <ErroInline msg={erro} />
      <div className="flex flex-wrap items-end gap-3">
        <select
          value={orientadorId}
          onChange={e => setOrientadorId(e.target.value)}
          className="border border-border rounded-md px-3 py-1.5 text-sm bg-background"
        >
          <option value="">Selecione um orientador/grupo</option>
          {orientadores.map(o => <option key={o.id} value={o.id}>{o.nome_completo}</option>)}
        </select>
        <Button variant="outline" size="sm" disabled={!orientadorId || exportando} onClick={handleExportar}>
          {exportando ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-1.5" />}
          Gerar PDF (ficha por bolsista)
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Gera um único PDF com uma página completa por bolsista do grupo selecionado (titulares e voluntários) — nome, CPF, RG, data de nascimento, endereço, contato e dados do responsável. Sem dados bancários. Pronto para destacar e inserir no processo enviado à Gerência Financeira.
      </p>
    </>
  )
}

// ── Hub — Central de relatórios ──────────────────────────────────────────────
// Mantém o nome "Historico" porque é o componente já roteado em /historico
// (App.jsx) — trocar o nome exigiria tocar o roteamento sem necessidade.
export function Historico() {
  const { edicaoSelecionada } = useAdmin()
  const edicaoId = edicaoSelecionada?.id ?? null
  const ano = edicaoSelecionada?.data_inicio ? new Date(edicaoSelecionada.data_inicio).getFullYear() : '2026'

  const [expanded, setExpanded] = useState(() => new Set())
  const [loaded, setLoaded] = useState(() => new Set())

  const toggle = useCallback((key) => {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
    setLoaded(prev => (prev.has(key) ? prev : new Set(prev).add(key)))
  }, [])

  // Resumos leves para os cabeçalhos dos cards (carregados no mount, não no expand).
  const [ciclos, setCiclos] = useState(null)
  const [contratos, setContratos] = useState(null)
  const [statusTally, setStatusTally] = useState(null)

  useEffect(() => {
    if (!edicaoId) return
    listarCiclos(edicaoId).then(setCiclos).catch(() => setCiclos([]))
  }, [edicaoId])

  // Uma linha por projeto selecionado da edição, no nome do orientador ATUAL
  // (substituídos não entram). O contrato assinado é histórico: se foi
  // assinado pelo orientador anterior, conta como emitido e a linha anota
  // quem assinou.
  useEffect(() => {
    if (!edicaoId) return
    supabase
      .from('projeto')
      .select('id, orientador:orientador_id(id, nome_completo, contrato_url, status), contrato(orientador_id, signatario:orientador_id(id, nome_completo, contrato_url))')
      .eq('edicao_id', edicaoId)
      .eq('status', 'selecionado')
      .then(({ data }) => {
        const linhas = (data ?? [])
          .filter(p => p.orientador && p.orientador.status !== 'substituido')
          .map(p => {
            const o = p.orientador
            const signatario = (p.contrato ?? []).map(c => c.signatario).find(Boolean) ?? null
            const assinadoPorOutro = signatario && signatario.id !== o.id ? signatario : null
            return {
              id: o.id,
              chave: p.id,
              nome_completo: o.nome_completo,
              contrato_url: o.contrato_url ?? assinadoPorOutro?.contrato_url ?? null,
              assinadoPor: assinadoPorOutro?.nome_completo ?? null,
            }
          })
          .sort((a, b) => (a.nome_completo ?? '').localeCompare(b.nome_completo ?? '', 'pt-BR'))
        setContratos(linhas)
      })
  }, [edicaoId])

  useEffect(() => {
    if (!edicaoId) return
    supabase.from('projeto').select('id').eq('edicao_id', edicaoId).then(({ data: projetos }) => {
      const ids = (projetos ?? []).map(p => p.id)
      if (!ids.length) { setStatusTally({ pendente: 0, em_andamento: 0, concluida: 0, recurso: 0 }); return }
      supabase.from('avaliacao').select('status').in('projeto_id', ids).then(({ data }) => {
        const tally = { pendente: 0, em_andamento: 0, concluida: 0, recurso: 0 }
        ;(data ?? []).forEach(a => { if (tally[a.status] !== undefined) tally[a.status]++ })
        setStatusTally(tally)
      })
    })
  }, [edicaoId])

  const emitidos = contratos?.filter(o => o.contrato_url).length ?? 0
  const totalOrientadores = contratos?.length ?? 0

  const totalAval = statusTally ? Object.values(statusTally).reduce((s, n) => s + n, 0) : 0
  const statusAvaliacaoLabel = !statusTally
    ? '...'
    : totalAval === 0
      ? 'Sem avaliações'
      : statusTally.concluida === totalAval
        ? 'Concluída'
        : 'Em andamento'
  const statusAvaliacaoVariant = statusAvaliacaoLabel === 'Concluída' ? 'success' : statusAvaliacaoLabel === 'Em andamento' ? 'default' : 'secondary'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Central de relatórios</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Financeiro, obrigações dos orientadores, contratos e avaliação em um só lugar.
        </p>
      </div>

      <div className="space-y-3">
        <RelatorioCard
          icon={DollarSign} iconBg="bg-emerald-100" iconColor="text-emerald-600"
          title="Financeiro"
          headerRight={<Badge variant="secondary" className="text-xs">Por orientador</Badge>}
          expanded={expanded.has('financeiro')} onToggle={() => toggle('financeiro')}
        >
          {loaded.has('financeiro') ? <FinanceiroBody ano={ano} edicaoId={edicaoId} /> : null}
        </RelatorioCard>

        <RelatorioCard
          icon={FileCheck2} iconBg="bg-[color:var(--dv-primaria-clara)]" iconColor="text-[color:var(--dv-primaria-texto)]"
          title="Relatório Mensal · Obrigações do Orientador"
          headerRight={<Badge variant="secondary" className="text-xs">{ciclos ? `${ciclos.length} ciclos` : '...'}</Badge>}
          expanded={expanded.has('mensal')} onToggle={() => toggle('mensal')}
        >
          {loaded.has('mensal') ? <RelatorioMensalBody edicaoId={edicaoId} ciclosIniciais={ciclos} /> : null}
        </RelatorioCard>

        <RelatorioCard
          icon={FileSignature} iconBg="bg-[color:var(--dv-primaria-clara)]" iconColor="text-[color:var(--dv-primaria-texto)]"
          title="Contratos"
          headerRight={<Badge variant="secondary" className="text-xs">{contratos ? `${emitidos}/${totalOrientadores} emitidos` : '...'}</Badge>}
          expanded={expanded.has('contratos')} onToggle={() => toggle('contratos')}
        >
          {loaded.has('contratos') ? <ContratosBody orientadores={contratos} ano={ano} /> : null}
        </RelatorioCard>

        <RelatorioCard
          icon={ClipboardCheck} iconBg="bg-amber-100" iconColor="text-amber-600"
          title="Avaliação"
          headerRight={<Badge variant={statusAvaliacaoVariant} className="text-xs">{statusAvaliacaoLabel}</Badge>}
          expanded={expanded.has('avaliacao')} onToggle={() => toggle('avaliacao')}
        >
          {loaded.has('avaliacao') ? <AvaliacaoBody edicaoId={edicaoId} statusTallyInicial={statusTally} /> : null}
        </RelatorioCard>

        <RelatorioCard
          icon={Settings2} iconBg="bg-slate-100" iconColor="text-slate-600"
          title="Relatório Personalizado"
          headerRight={<Badge variant="secondary" className="text-xs">Monte sua própria planilha</Badge>}
          expanded={expanded.has('personalizado')} onToggle={() => toggle('personalizado')}
        >
          {loaded.has('personalizado') ? <RelatorioPersonalizadoBody ano={ano} edicaoId={edicaoId} /> : null}
        </RelatorioCard>

        <RelatorioCard
          icon={IdCard} iconBg="bg-cyan-100" iconColor="text-cyan-600"
          title="Ficha Cadastral Individual (Bolsistas)"
          headerRight={<Badge variant="secondary" className="text-xs">Por orientador/grupo</Badge>}
          expanded={expanded.has('ficha-cadastral')} onToggle={() => toggle('ficha-cadastral')}
        >
          {loaded.has('ficha-cadastral') ? <FichaCadastralBody ano={ano} edicaoId={edicaoId} /> : null}
        </RelatorioCard>
      </div>
    </div>
  )
}
