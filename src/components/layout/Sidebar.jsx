import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  Award,
  BarChart2,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  DollarSign,
  FileCheck2,
  ExternalLink,
  FileSignature,
  FileUp,
  FlaskConical,
  GraduationCap,
  Globe,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Network,
  Send,
  Settings2,
  ShieldCheck,
  Trophy,
  Users,
  Video,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Separator } from '@/components/ui/separator'
import { useAdmin } from '@/contexts/AdminContext'
import { useSecretaria } from '@/contexts/SecretariaAuthContext'
import { edicaoService } from '@/lib/db'
import { contarPagamentosEmAtencao } from '@/lib/pagamentos'
import { listarCndVencendoEmBreve } from '@/lib/cnd'
import { contarSolicitacoesSubstituicaoPendentes } from '@/lib/substituicoes'
import { contarSolicitacoesSubstituicaoOrientadorPendentes } from '@/lib/substituicoesOrientador'
import { PROGRAMAS as PROGRAMAS_REGISTRO, getProgramaByProgramaId } from '@/lib/programas'

// URL do site público institucional do FACITEC — configurada via VITE_URL_PORTAL_PUBLICO (.env).
const URL_PORTAL_PUBLICO = import.meta.env.VITE_URL_PORTAL_PUBLICO || 'https://facitecnews.com.br'

// ── Programa dropdown data — deriva de src/lib/programas.js (fonte única) ──
const PROGRAMAS = PROGRAMAS_REGISTRO.map((p) => ({ id: p.programaId, slug: p.slug, label: p.nome, cor: p.cor, ativo: p.ativo }))

const ICONS_OUTROS_PROGRAMAS = { PROFICJR: FlaskConical, PROFICJOVEM: BookOpen, POSGRADUACAO: GraduationCap }

// ── Rotas do nível Sistema (fora de qualquer programa) ──────────────────────
const SISTEMA_PATHS = ['/admin', '/admin/painel', '/importacao', '/admin/configuracao-inscricao', '/edicoes', '/admin/acervo']

function isSistemaPath(pathname) {
  return SISTEMA_PATHS.includes(pathname)
}

// Dentro de uma edição legada do Acervo (/admin/acervo/:edicaoId/projetos etc.)
// a sidebar troca para o menu "Registros" — não é nem Sistema nem Programa.
function edicaoIdDoAcervo(pathname) {
  const match = pathname.match(/^\/admin\/acervo\/([^/]+)\//)
  return match ? match[1] : null
}

// ── Menu — nível Sistema ─────────────────────────────────────────────────────
function buildCategoriasSistema() {
  return [
    {
      titulo: 'Sistema',
      itens: [
        { label: 'Painel', href: '/admin/painel', icon: LayoutDashboard, exact: true },
        { label: 'Programas', href: '/admin', icon: LayoutGrid, exact: true },
        { label: 'Portal público', href: URL_PORTAL_PUBLICO, icon: Globe, external: true },
      ],
    },
    {
      titulo: 'Público externo',
      itens: [
        { label: 'Cadastro de avaliadores', href: '/avaliador/login', icon: Users, external: true },
      ],
    },
    {
      titulo: 'Administração',
      itens: [
        { label: 'Acervo', href: '/admin/acervo', icon: Archive },
        { label: 'Importação', href: '/importacao', icon: FileUp },
        { label: 'Configurações do sistema', href: '/admin/configuracao-inscricao', icon: Settings2 },
      ],
    },
    {
      titulo: 'Relatórios',
      itens: [
        { label: 'Relatório Atividades NRH', href: '/admin/relatorio-nrh', icon: Send },
      ],
    },
  ]
}

// ── Menu — nível Acervo/Edição legada ────────────────────────────────────────
function buildCategoriasAcervoEdicao(edicaoId) {
  return [
    {
      titulo: 'Registros',
      itens: [
        { label: 'Projetos', href: `/admin/acervo/${edicaoId}/projetos`, icon: FlaskConical },
        { label: 'Orientadores', href: `/admin/acervo/${edicaoId}/orientadores`, icon: Users },
        { label: 'Bolsistas Jr', href: `/admin/acervo/${edicaoId}/bolsistas`, icon: GraduationCap },
        { label: 'Inscritos', href: `/admin/acervo/${edicaoId}/inscritos`, icon: ClipboardList },
        { label: 'Documentos disponíveis', href: `/admin/acervo/${edicaoId}/documentos-disponiveis`, icon: FileUp },
      ],
    },
  ]
}

// ── Menu — nível Programa/Edição ─────────────────────────────────────────────
function buildCategoriasPrograma(ano, slug, programaNome, financeiroBadge, substituicoesBadge, cndBadge) {
  return [
    {
      titulo: 'Visão geral',
      itens: [
        { label: `Painel do ${programaNome}`, href: `/admin/${slug}/${ano}/painel`, icon: LayoutDashboard, exact: true },
        {
          label: 'Configurações', icon: Settings2, group: true,
          itens: [
            { label: 'Ficha de inscrição', href: `/admin/${slug}/${ano}/configuracao`, exact: true },
          ],
        },
      ],
    },
    {
      titulo: 'Processo seletivo',
      itens: [
        { label: 'Inscritos', href: `/admin/${slug}/${ano}/inscritos`, icon: ClipboardList },
        { label: 'Avaliação', href: `/admin/${slug}/${ano}/avaliacoes`, icon: ClipboardCheck },
        { label: 'Classificação', href: `/admin/${slug}/${ano}/classificacao`, icon: Trophy },
        { label: 'Recursos', href: `/admin/${slug}/${ano}/recursos`, icon: Inbox },
      ],
    },
    {
      titulo: 'Orientadores e bolsistas',
      itens: [
        { label: 'Orientadores', href: `/admin/${slug}/${ano}/orientadores`, icon: Users },
        { label: 'Bolsistas', href: `/admin/${slug}/${ano}/bolsistas`, icon: GraduationCap },
        { label: 'Organização (M2)', href: `/admin/${slug}/${ano}/m2`, icon: Network },
        { label: 'Substituições', href: `/admin/${slug}/${ano}/substituicoes`, icon: ArrowLeftRight, badge: substituicoesBadge > 0 ? substituicoesBadge : undefined },
        { label: 'Contratos', href: `/admin/${slug}/${ano}/m2/contratos`, icon: FileSignature },
        { label: 'Obrigações do orientador', href: `/admin/${slug}/${ano}/relatorios-mensais`, icon: FileCheck2 },
        // Só faz sentido para o PIBIC Jr por enquanto — o edital do PROFIC Jr
        // não foi conferido para esta exigência de vídeo (ver video_acompanhamento_setup.sql).
        ...(slug === 'pibic-jr' ? [{ label: 'Vídeos de acompanhamento', href: `/admin/${slug}/${ano}/videos-acompanhamento`, icon: Video }] : []),
      ],
    },
    // Avaliação dos estandes no encerramento — por ora só no PIBIC Jr
    // (edital 01/2026, item 18.5). O Comitê usa as telas /comite/*.
    ...(slug === 'pibic-jr' ? [{
      titulo: 'Encerramento',
      itens: [
        { label: 'Avaliação do Comitê', href: `/admin/${slug}/${ano}/avaliacao-comite`, icon: Award },
      ],
    }] : []),
    {
      titulo: 'Relatórios e financeiro',
      itens: [
        { label: 'Central de relatórios', href: `/admin/${slug}/${ano}/historico`, icon: BarChart2 },
        { label: 'Financeiro', href: `/admin/${slug}/${ano}/financeiro`, icon: DollarSign, badge: financeiroBadge > 0 ? financeiroBadge : undefined },
        { label: 'Gestão de CNDs', href: `/admin/${slug}/${ano}/cnds`, icon: ShieldCheck, badge: cndBadge > 0 ? cndBadge : undefined },
      ],
    },
  ]
}

const OUTROS_PROGRAMAS = PROGRAMAS
  .filter((p) => !p.ativo)
  .map((p) => ({ label: p.label, icon: ICONS_OUTROS_PROGRAMAS[p.id] ?? FlaskConical }))

// ── Helpers ──────────────────────────────────────────────────────────────────
function isItemActive(pathname, item) {
  if (item.external) return false
  if (item.exact) return pathname === item.href
  return pathname === item.href || pathname.startsWith(item.href + '/')
}

// ── Dropdown (custom) ────────────────────────────────────────────────────────
function Dropdown({ label, icon: Icon, children, collapsed }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    function handle(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [open])

  if (collapsed) return null

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium text-sidebar-foreground hover:bg-white/10 transition-colors"
      >
        {Icon && <Icon className="w-4 h-4 shrink-0 text-sidebar-foreground" />}
        <span className="flex-1 text-left truncate">{label}</span>
        <ChevronDown className={cn('w-3.5 h-3.5 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-border rounded-md shadow-md overflow-hidden"
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  )
}

// ── Section label ────────────────────────────────────────────────────────────
function SectionLabel({ children, collapsed }) {
  if (collapsed) return <div className="my-1 border-t border-sidebar-border" />
  return (
    <p className="mt-4 mb-1 px-3 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/70 select-none">
      {children}
    </p>
  )
}

// ── Nav item ─────────────────────────────────────────────────────────────────
function NavItem({ item, collapsed, pathname }) {
  const active = isItemActive(pathname, item)
  const Icon = item.icon

  const cls = cn(
    'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
    active
      ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_3px_0_0_var(--dv-primaria)]'
      : 'text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-accent-foreground'
  )

  if (item.external) {
    return (
      <a
        href={item.href}
        target="_blank"
        rel="noopener noreferrer"
        title={collapsed ? item.label : undefined}
        className={cls}
      >
        <Icon className="w-5 h-5 shrink-0" />
        {!collapsed && (
          <>
            <span className="truncate flex-1">{item.label}</span>
            <ExternalLink className="w-3 h-3 shrink-0 opacity-40" />
          </>
        )}
      </a>
    )
  }

  return (
    <NavLink
      to={item.href}
      title={collapsed ? item.label : undefined}
      className={cls}
    >
      <Icon className="w-5 h-5 shrink-0" />
      {!collapsed && <span className="truncate flex-1">{item.label}</span>}
      {!collapsed && !!item.badge && (
        <span className="shrink-0 inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full bg-[var(--dv-erro)] text-white text-xs font-bold">
          {item.badge}
        </span>
      )}
    </NavLink>
  )
}

// ── Nav group (item com submenu, ex: Configurações) ──────────────────────────
function NavGroupItem({ item, collapsed, pathname }) {
  const hasActiveChild = item.itens.some((c) => isItemActive(pathname, c))
  const [open, setOpen] = useState(hasActiveChild)
  const Icon = item.icon

  useEffect(() => {
    if (hasActiveChild) setOpen(true)
  }, [hasActiveChild])

  // Sidebar recolhida: sem espaço para submenu, leva direto ao único item.
  if (collapsed) {
    const first = item.itens[0]
    return (
      <NavLink
        to={first.href}
        title={item.label}
        className={cn(
          'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
          hasActiveChild
            ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_3px_0_0_var(--dv-primaria)]'
            : 'text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-accent-foreground'
        )}
      >
        <Icon className="w-5 h-5 shrink-0" />
      </NavLink>
    )
  }

  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'w-full flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
          hasActiveChild
            ? 'text-sidebar-accent-foreground font-semibold'
            : 'text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-accent-foreground'
        )}
      >
        <Icon className="w-5 h-5 shrink-0" />
        <span className="truncate flex-1 text-left">{item.label}</span>
        <ChevronDown className={cn('w-3.5 h-3.5 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="ml-4 pl-3 border-l border-sidebar-border space-y-0.5 mt-0.5">
          {item.itens.map((child) => {
            const childActive = isItemActive(pathname, child)
            return (
              <NavLink
                key={child.href}
                to={child.href}
                className={cn(
                  'flex items-center rounded-md px-3 py-2 text-sm font-medium transition-colors truncate',
                  childActive
                    ? 'bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_3px_0_0_var(--dv-primaria)]'
                    : 'text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-accent-foreground'
                )}
              >
                {child.label}
              </NavLink>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Main Sidebar ─────────────────────────────────────────────────────────────
export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { edicoes, edicaoSelecionada, setEdicaoSelecionada, programaSelecionado } = useAdmin()
  const { logout } = useSecretaria()

  const [edicaoAcervo, setEdicaoAcervo] = useState(null)
  const edicaoIdAcervo = edicaoIdDoAcervo(location.pathname)

  useEffect(() => {
    if (!edicaoIdAcervo) { setEdicaoAcervo(null); return }
    let cancelado = false
    edicaoService.get(edicaoIdAcervo).then((e) => { if (!cancelado) setEdicaoAcervo(e) }).catch(() => {})
    return () => { cancelado = true }
  }, [edicaoIdAcervo])

  const [financeiroAlertas, setFinanceiroAlertas] = useState(0)
  // Contador próprio do item "Gestão de CNDs" (14/10/2026) — mesma consulta
  // que já era feita aqui para compor o badge do Financeiro, só que também
  // guardada à parte, sem mudar em nada o cálculo de financeiroAlertas.
  const [cndAlertas, setCndAlertas] = useState(0)
  const edicaoSelecionadaId = edicaoSelecionada?.id

  useEffect(() => {
    if (!edicaoSelecionadaId) { setFinanceiroAlertas(0); setCndAlertas(0); return }
    let ativo = true
    Promise.all([
      contarPagamentosEmAtencao(edicaoSelecionadaId),
      listarCndVencendoEmBreve(edicaoSelecionadaId, 15),
    ]).then(([countPagamentos, cndVencendo]) => {
      if (ativo) {
        setFinanceiroAlertas(countPagamentos + cndVencendo.length)
        setCndAlertas(cndVencendo.length)
      }
    }).catch(() => {})
    return () => { ativo = false }
  }, [edicaoSelecionadaId])

  // Pedidos de substituição (bolsista + orientador) pendentes — não depende
  // da edição selecionada (são poucos e urgentes, não vale esconder atrás
  // do filtro). O badge soma os dois tipos num único número, mesmo padrão
  // já usado para bolsista — ver claude/facitec-conecta-plano-substituicao-orientador.md.
  const [substituicoesBolsistaPendentes, setSubstituicoesBolsistaPendentes] = useState(0)
  const [substituicoesOrientadorPendentes, setSubstituicoesOrientadorPendentes] = useState(0)
  const substituicoesPendentes = substituicoesBolsistaPendentes + substituicoesOrientadorPendentes

  useEffect(() => {
    let ativo = true
    function carregar() {
      contarSolicitacoesSubstituicaoPendentes().then((n) => { if (ativo) setSubstituicoesBolsistaPendentes(n) }).catch(() => {})
      contarSolicitacoesSubstituicaoOrientadorPendentes().then((n) => { if (ativo) setSubstituicoesOrientadorPendentes(n) }).catch(() => {})
    }
    carregar()
    const intervalo = setInterval(carregar, 60000)
    return () => { ativo = false; clearInterval(intervalo) }
  }, [])

  const ano = edicaoSelecionada?.ano_referencia ?? '2026'
  const isSistema = isSistemaPath(location.pathname)
  const programaAtual = PROGRAMAS.find((p) => p.id === programaSelecionado)
  const programaAcervo = edicaoAcervo ? getProgramaByProgramaId(edicaoAcervo.programa_id) : null
  const categorias = edicaoIdAcervo
    ? buildCategoriasAcervoEdicao(edicaoIdAcervo)
    : isSistema
      ? buildCategoriasSistema()
      : buildCategoriasPrograma(ano, programaAtual?.slug ?? 'pibic-jr', programaAtual?.label ?? 'Programa', financeiroAlertas, substituicoesPendentes, cndAlertas)

  return (
    <aside
      className={cn(
        'relative flex flex-col bg-sidebar text-sidebar-foreground transition-all duration-300 shrink-0',
        collapsed ? 'w-16' : 'w-64'
      )}
    >
      {/* ── Logo ── */}
      <div className={cn('flex items-center min-h-[72px] py-4', collapsed ? 'justify-center px-2' : 'px-4')}>
        {collapsed ? (
          <img src="/facitec-conecta-icone.svg" alt="FACITEC CONECTA" className="h-9 w-9 shrink-0 rounded-lg" />
        ) : (
          <img
            src="/identidade/facitec-conecta-assinatura-branca.svg"
            alt="FACITEC CONECTA"
            className="h-10 w-auto max-w-full"
          />
        )}
      </div>

      <Separator className="bg-sidebar-border" />

      {/* ── Voltar ao Acervo (dentro de uma edição legada) ── */}
      {!collapsed && edicaoIdAcervo && (
        <div className="px-3 pt-3 pb-1">
          <button
            onClick={() => navigate('/admin/acervo')}
            className="flex items-center gap-1.5 text-xs text-sidebar-foreground hover:text-sidebar-accent-foreground transition-colors mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Voltar ao Acervo
          </button>
          <p className="text-sm font-semibold text-white truncate">
            {programaAcervo?.nome ?? 'Acervo'}
          </p>
          <p className="text-xs text-sidebar-foreground">
            {edicaoAcervo ? `Edição ${edicaoAcervo.ano_referencia}` : 'Carregando…'}
          </p>
        </div>
      )}

      {/* ── Selectors ── */}
      {!collapsed && !isSistema && !edicaoIdAcervo && (
        <div className="px-2 pt-3 pb-1 space-y-1">
          {/* Programa */}
          <Dropdown label={programaAtual?.label ?? 'Programa'} icon={FlaskConical} collapsed={collapsed}>
            {PROGRAMAS.map((p) => (
              <button
                key={p.id}
                disabled={!p.ativo}
                className={cn(
                  'w-full text-left px-4 py-2 text-sm transition-colors',
                  p.ativo
                    ? 'text-[var(--dv-primaria-texto)] font-semibold bg-[var(--dv-primaria-clara)]'
                    : 'text-gray-300 cursor-not-allowed'
                )}
              >
                {p.label}
              </button>
            ))}
          </Dropdown>

          {/* Edição */}
          <Dropdown
            label={edicaoSelecionada ? `Edição ${ano}` : 'Selecionar edição'}
            collapsed={collapsed}
          >
            {edicoes.length === 0 && (
              <p className="px-4 py-2 text-xs text-gray-400">Nenhuma edição encontrada</p>
            )}
            {edicoes.map((e) => (
              <button
                key={e.id}
                onClick={() => setEdicaoSelecionada(e)}
                className={cn(
                  'w-full text-left px-4 py-2 text-sm transition-colors hover:bg-gray-50',
                  edicaoSelecionada?.id === e.id
                    ? 'text-[var(--dv-primaria-texto)] font-semibold bg-[var(--dv-primaria-clara)]'
                    : 'text-gray-700'
                )}
              >
                Edição {e.ano_referencia}
                {e.status === 'ativo' && (
                  <span className="ml-2 text-[10px] font-semibold text-green-600 uppercase">ativa</span>
                )}
              </button>
            ))}
          </Dropdown>
        </div>
      )}

      {!isSistema && <Separator className="bg-sidebar-border mt-2" />}

      {/* ── Navigation ── */}
      <nav className="flex-1 px-2 py-2 overflow-y-auto">
        {categorias.map((cat) => (
          <div key={cat.titulo}>
            <SectionLabel collapsed={collapsed}>{cat.titulo}</SectionLabel>
            {cat.itens.map((item) => (
              item.group
                ? <NavGroupItem key={item.label} item={item} collapsed={collapsed} pathname={location.pathname} />
                : <NavItem key={item.href} item={item} collapsed={collapsed} pathname={location.pathname} />
            ))}
          </div>
        ))}

        {/* Outros programas — apenas no nível Sistema */}
        {isSistema && (
          <>
            <SectionLabel collapsed={collapsed}>Outros programas</SectionLabel>
            {OUTROS_PROGRAMAS.map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.label}
                  title={collapsed ? item.label : undefined}
                  className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm opacity-35 cursor-not-allowed select-none"
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </div>
              )
            })}
          </>
        )}
      </nav>

      <Separator className="bg-sidebar-border" />

      {/* ── Footer ── */}
      <div className="px-2 py-2 space-y-0.5">
        <button
          onClick={async () => { await logout(); navigate('/login/secretaria') }}
          title={collapsed ? 'Sair' : undefined}
          className="w-full flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-accent-foreground transition-colors"
        >
          <LogOut className="w-5 h-5 shrink-0" />
          {!collapsed && <span className="truncate">Sair</span>}
        </button>
      </div>

      {/* ── Collapse toggle ── */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className={cn(
          'absolute -right-3 top-20 z-10',
          'flex items-center justify-center w-6 h-6 rounded-full',
          'bg-sidebar text-sidebar-foreground border border-sidebar-border',
          'hover:bg-sidebar-accent transition-colors shadow-sm'
        )}
        aria-label={collapsed ? 'Expandir sidebar' : 'Recolher sidebar'}
      >
        {collapsed
          ? <ChevronRight className="w-3.5 h-3.5" />
          : <ChevronLeft className="w-3.5 h-3.5" />
        }
      </button>
    </aside>
  )
}
