// Sessão do Comitê Avaliador (avaliação dos estandes da exposição).
// Cada cadeira tem um titular (entra com o próprio e-mail) e um suplente
// (entra com nome de usuário, ex.: "SuplenteJulio", que só funciona depois que
// a Secretaria ativa a suplência). Pela RLS, quem é do comitê só enxerga a
// própria cadeira — se a consulta vier vazia, o acesso não vale.
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

const ComiteContext = createContext(null)

export const MSG_NAO_E_COMITE = 'Este acesso não pertence ao Comitê Avaliador.'
export const MSG_SUPLENCIA_INATIVA = 'Este acesso de suplência ainda não foi ativado pela Secretaria Executiva.'

class ErroAcesso extends Error {}

// Lê papel e cadeira de quem está logado. Lança ErroAcesso com a mensagem
// certa para cada caso; erro de rede sobe como Error comum.
async function carregarAcesso(user) {
  const { data: papel, error: erroPapel } = await supabase.rpc('get_my_role')
  if (erroPapel) throw new Error('Não foi possível conferir seu acesso. Confira a internet e tente de novo.')
  if (papel !== 'comite') throw new ErroAcesso(MSG_NAO_E_COMITE)

  const { data: cadeira, error: erroCadeira } = await supabase
    .from('comite_cadeira')
    .select('*')
    .maybeSingle()
  if (erroCadeira) throw new Error('Não foi possível conferir seu acesso. Confira a internet e tente de novo.')
  if (!cadeira) throw new ErroAcesso(MSG_SUPLENCIA_INATIVA)

  const ehSuplente = cadeira.suplente_user_id === user.id && cadeira.titular_user_id !== user.id
  return { cadeira, ehSuplente }
}

export function ComiteProvider({ children }) {
  const [estado, setEstado] = useState({ carregando: true, user: null, cadeira: null, ehSuplente: false })

  const recarregar = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      setEstado({ carregando: false, user: null, cadeira: null, ehSuplente: false })
      return null
    }
    try {
      const acesso = await carregarAcesso(session.user)
      setEstado({ carregando: false, user: session.user, ...acesso })
      return acesso
    } catch {
      // Sessão de outro perfil (ex.: Secretaria no mesmo navegador) ou
      // suplência desativada: trata como "sem acesso ao comitê", sem
      // derrubar a sessão alheia. O login resolve.
      setEstado({ carregando: false, user: session.user, cadeira: null, ehSuplente: false })
      return null
    }
  }, [])

  useEffect(() => {
    recarregar()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === 'SIGNED_OUT') {
        setEstado({ carregando: false, user: null, cadeira: null, ehSuplente: false })
      }
    })
    return () => subscription.unsubscribe()
  }, [recarregar])

  async function login(usuarioOuEmail, senha) {
    let email = usuarioOuEmail.trim()
    if (!email.includes('@')) {
      const { data, error } = await supabase.rpc('resolver_login_comite', { p_usuario: email })
      if (error) throw new Error('Não foi possível entrar agora. Confira a internet e tente de novo.')
      if (!data) throw new Error('Usuário ou senha incorretos.')
      email = data
    }

    const { data: auth, error: erroLogin } = await supabase.auth.signInWithPassword({ email, password: senha })
    if (erroLogin) {
      throw new Error(usuarioOuEmail.includes('@') ? 'E-mail ou senha incorretos.' : 'Usuário ou senha incorretos.')
    }

    try {
      const acesso = await carregarAcesso(auth.user)
      setEstado({ carregando: false, user: auth.user, ...acesso })
      return acesso
    } catch (erro) {
      await supabase.auth.signOut()
      setEstado({ carregando: false, user: null, cadeira: null, ehSuplente: false })
      throw erro instanceof ErroAcesso ? erro : new Error(erro.message)
    }
  }

  async function logout() {
    await supabase.auth.signOut()
    setEstado({ carregando: false, user: null, cadeira: null, ehSuplente: false })
  }

  return (
    <ComiteContext.Provider value={{ ...estado, login, logout, recarregar }}>
      {children}
    </ComiteContext.Provider>
  )
}

export function useComite() {
  const ctx = useContext(ComiteContext)
  if (!ctx) throw new Error('useComite deve ser usado dentro de ComiteProvider')
  return ctx
}
