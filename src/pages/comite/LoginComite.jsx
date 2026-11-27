import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useComite } from '@/contexts/ComiteContext'

export const campoComite =
  'w-full px-3 py-2 min-h-[48px] border border-[var(--dv-borda)] rounded-[var(--dv-raio-sm)] text-base text-[var(--dv-texto)] bg-white focus:outline-none focus:border-[var(--dv-primaria)] focus:ring-2 focus:ring-[var(--dv-primaria-clara)]'
export const botaoPrimarioComite =
  'w-full min-h-[48px] px-4 bg-[var(--dv-primaria)] text-[var(--dv-texto-sobre-primaria)] text-base font-semibold rounded-[var(--dv-raio-md)] hover:bg-[var(--dv-primaria-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors'

// Fundo azul-marinho, assinatura branca e cartão branco — o mesmo visual de
// entrada do Portal do Orientador (LoginOrientador.jsx).
export function MolduraEntradaComite({ titulo, subtitulo, children }) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--dv-marinho)]">
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-sm">
          <div className="text-center mb-6">
            <img
              src="/identidade/facitec-conecta-assinatura-branca.svg"
              alt="FACITEC Conecta"
              className="h-14 w-auto mx-auto mb-4"
            />
            <h1 className="text-2xl font-bold text-white">{titulo}</h1>
            {subtitulo && <p className="text-sm mt-1 text-[var(--dv-texto-suave-escuro)]">{subtitulo}</p>}
          </div>
          <div className="bg-white rounded-[var(--dv-raio-lg)] shadow-xl p-6 space-y-4">{children}</div>
        </div>
      </main>
      <footer className="px-6 py-4 text-center">
        <p className="text-xs text-[var(--dv-texto-suave-escuro)] opacity-70">
          Fundo Municipal de Ciência e Tecnologia de Vitória/ES · CDTIV
        </p>
      </footer>
    </div>
  )
}

export function CaixaErro({ children }) {
  return (
    <div role="alert" className="rounded-[var(--dv-raio-sm)] bg-[var(--dv-erro-fundo)] px-4 py-3 text-sm text-[var(--dv-erro)]">
      {children}
    </div>
  )
}

export function LoginComite() {
  const { login, carregando, cadeira } = useComite()
  const navigate = useNavigate()
  const location = useLocation()
  const destino = location.state?.de ?? '/comite'

  const [usuario, setUsuario] = useState('')
  const [senha, setSenha] = useState('')
  const [entrando, setEntrando] = useState(false)
  const [erro, setErro] = useState(null)

  // Já está logado com uma cadeira válida: segue direto.
  if (!carregando && cadeira && !entrando) return <Navigate to={destino} replace />

  async function entrar(e) {
    e.preventDefault()
    setErro(null)
    setEntrando(true)
    try {
      await login(usuario, senha)
      navigate(destino, { replace: true })
    } catch (err) {
      setErro(err.message || 'Não foi possível entrar. Confira seus dados e tente de novo.')
      setEntrando(false)
    }
  }

  return (
    <MolduraEntradaComite titulo="Comitê Avaliador" subtitulo="Avaliação dos estandes · PIBIC Jr">
      {erro && <CaixaErro>{erro}</CaixaErro>}
      <form onSubmit={entrar} className="space-y-4">
        <div className="space-y-1">
          <label htmlFor="comite-usuario" className="block text-sm font-medium text-[var(--dv-texto)]">
            Usuário ou e-mail
          </label>
          <input
            id="comite-usuario"
            type="text"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={usuario}
            onChange={e => setUsuario(e.target.value)}
            required
            autoFocus
            className={campoComite}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="comite-senha" className="block text-sm font-medium text-[var(--dv-texto)]">
            Senha
          </label>
          <input
            id="comite-senha"
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={e => setSenha(e.target.value)}
            required
            className={campoComite}
          />
        </div>
        <button type="submit" disabled={entrando} className={botaoPrimarioComite}>
          {entrando ? 'Entrando...' : 'Entrar'}
        </button>
      </form>
      <p className="text-sm text-[var(--dv-texto-secundario)]">
        Titulares entram com o próprio e-mail. Suplentes entram com o usuário recebido da Secretaria.
      </p>
    </MolduraEntradaComite>
  )
}
