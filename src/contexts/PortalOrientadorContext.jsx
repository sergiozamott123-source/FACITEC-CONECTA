import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'

const PortalOrientadorContext = createContext(null)

const SESSION_KEY = 'orientador_session'

export function PortalOrientadorProvider({ children }) {
  const [orientador, setOrientador] = useState(null)
  const [projeto, setProjeto] = useState(null)
  const [loading, setLoading] = useState(true)
  // Id do usuário cujo orientador já foi carregado. O Supabase dispara
  // eventos de sessão (SIGNED_IN, TOKEN_REFRESHED) quando a janela volta a
  // ficar ativa — por exemplo, ao fechar a janela de escolher arquivo. Se o
  // usuário é o mesmo, atualizamos os dados em segundo plano, sem mostrar
  // "Verificando acesso...", para não desmontar o formulário aberto
  // (bug do anexo de fotos no relatório mensal, 10/12/2026).
  const carregadoParaRef = useRef(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        fetchOrientadorByUserId(session.user.id)
      } else {
        const cached = localStorage.getItem(SESSION_KEY)
        if (cached) {
          try {
            const parsed = JSON.parse(cached)
            setOrientador(parsed.orientador)
            setProjeto(parsed.projeto)
          } catch {}
        }
        setLoading(false)
      }
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        fetchOrientadorByUserId(session.user.id)
      } else {
        carregadoParaRef.current = null
        setOrientador(null)
        setProjeto(null)
        localStorage.removeItem(SESSION_KEY)
        setLoading(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function fetchOrientadorByUserId(userId) {
    const silencioso = carregadoParaRef.current === userId
    if (!silencioso) setLoading(true)
    const { data: orData } = await supabase
      .from('orientador')
      .select('*')
      .eq('auth_user_id', userId)
      .maybeSingle()

    if (!orData) { setLoading(false); return }

    let prData = null
    if (orData.status === 'substituido') {
      // Orientador já substituído: mantém acesso de consulta ao projeto que
      // ele orientava, mesmo que projeto.orientador_id já aponte para o
      // novo orientador — ver aprovar_substituicao_orientador() e o plano
      // em claude/facitec-conecta-plano-substituicao-orientador.md.
      const { data: histData } = await supabase
        .from('substituicao_orientador')
        .select('projeto_id')
        .eq('orientador_saiu_id', orData.id)
        .order('data_substituicao', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (histData?.projeto_id) {
        const { data: pr } = await supabase
          .from('projeto')
          .select('*, edicao:edicao_id(id, programa_id, ano_referencia, numero_edital)')
          .eq('id', histData.projeto_id)
          .maybeSingle()
        prData = pr ?? null
      }
    } else {
      const { data: pr } = await supabase
        .from('projeto')
        .select('*, edicao:edicao_id(id, programa_id, ano_referencia, numero_edital)')
        .eq('orientador_id', orData.id)
        .eq('status', 'selecionado')
        .maybeSingle()
      prData = pr ?? null
    }

    const novoCache = JSON.stringify({ orientador: orData, projeto: prData })
    // Renovação de sessão sem mudança nos dados: mantém os mesmos objetos,
    // senão as telas que dependem de [projeto] recarregam e apagam o que o
    // orientador está fazendo (ex.: foto sendo anexada no relatório mensal).
    if (silencioso && localStorage.getItem(SESSION_KEY) === novoCache) {
      setLoading(false)
      return
    }
    carregadoParaRef.current = userId
    setOrientador(orData)
    setProjeto(prData ?? null)
    localStorage.setItem(SESSION_KEY, novoCache)
    setLoading(false)
  }

  async function login(email, senha) {
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    })

    if (authError) {
      throw new Error('E-mail ou senha incorretos.')
    }
  }

  async function logout() {
    await supabase.auth.signOut()
    carregadoParaRef.current = null
    setOrientador(null)
    setProjeto(null)
    localStorage.removeItem(SESSION_KEY)
  }

  const somenteLeitura = orientador?.status === 'substituido'

  return (
    <PortalOrientadorContext.Provider value={{ orientador, projeto, loading, login, logout, setOrientador, somenteLeitura }}>
      {children}
    </PortalOrientadorContext.Provider>
  )
}

export function usePortalOrientador() {
  const ctx = useContext(PortalOrientadorContext)
  if (!ctx) throw new Error('usePortalOrientador deve ser usado dentro de PortalOrientadorProvider')
  return ctx
}
