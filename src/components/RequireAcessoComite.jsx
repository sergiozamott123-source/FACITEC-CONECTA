import { Navigate, useLocation } from 'react-router-dom'
import { useComite } from '@/contexts/ComiteContext'

// Protege as telas do Comitê Avaliador. Sem acesso, vai para o login e volta
// depois para a mesma tela (é assim que o QR Code do estande funciona).
// Suplente que ainda não disse quem está usando o acesso passa antes pela
// identificação.
export function RequireAcessoComite({ children, identificacao = false }) {
  const { carregando, cadeira, ehSuplente } = useComite()
  const location = useLocation()
  const destino = location.state?.de ?? location.pathname

  if (carregando) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--dv-fundo)]">
        <p className="text-[var(--dv-texto-secundario)] text-sm">Verificando acesso...</p>
      </div>
    )
  }

  if (!cadeira) return <Navigate to="/comite/login" replace state={{ de: destino }} />

  const precisaIdentificar = ehSuplente && !cadeira.operador_nome?.trim()

  if (identificacao) {
    // A tela de identificação só vale para o suplente que ainda não se identificou.
    if (!precisaIdentificar) return <Navigate to={location.state?.de ?? '/comite'} replace />
    return children
  }

  if (precisaIdentificar) return <Navigate to="/comite/identificacao" replace state={{ de: destino }} />
  return children
}
