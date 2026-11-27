import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useComite } from '@/contexts/ComiteContext'
import { ehFalhaDeRede } from '@/lib/avaliacaoExposicao'
import { MolduraEntradaComite, CaixaErro, campoComite, botaoPrimarioComite } from './LoginComite'

// Só para o suplente (com a suplência ativa) que ainda não disse quem está
// usando o acesso. O nome fica registrado na cadeira e nas fichas.
export function IdentificacaoSuplente() {
  const { recarregar, logout } = useComite()
  const navigate = useNavigate()
  const location = useLocation()
  const destino = location.state?.de ?? '/comite'

  const [nome, setNome] = useState('')
  const [instituicao, setInstituicao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState(null)

  async function confirmar(e) {
    e.preventDefault()
    setErro(null)
    if (nome.trim().length < 5) {
      setErro('Informe o nome completo (mínimo de 5 caracteres).')
      return
    }
    setSalvando(true)
    const { error } = await supabase.rpc('registrar_operador_suplente', {
      p_nome: nome.trim(),
      p_instituicao: instituicao.trim() || null,
    })
    if (error) {
      setErro(ehFalhaDeRede(error)
        ? 'Sem conexão com a internet. Confira o sinal e tente de novo.'
        : 'Não foi possível registrar seu nome agora. Tente de novo. Se o problema continuar, procure a Secretaria Executiva.')
      setSalvando(false)
      return
    }
    const acesso = await recarregar()
    if (!acesso?.cadeira?.operador_nome) {
      setErro('Este acesso de suplência não está mais ativo. Procure a Secretaria Executiva.')
      setSalvando(false)
      return
    }
    navigate(destino, { replace: true })
  }

  return (
    <MolduraEntradaComite titulo="Quem está usando este acesso?">
      {erro && <CaixaErro>{erro}</CaixaErro>}
      <form onSubmit={confirmar} className="space-y-4" noValidate>
        <div className="space-y-1">
          <label htmlFor="operador-nome" className="block text-sm font-medium text-[var(--dv-texto)]">
            Nome completo <span className="text-[var(--dv-erro)]">*</span>
          </label>
          <input
            id="operador-nome"
            type="text"
            autoComplete="name"
            value={nome}
            onChange={e => setNome(e.target.value)}
            required
            minLength={5}
            autoFocus
            className={campoComite}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="operador-instituicao" className="block text-sm font-medium text-[var(--dv-texto)]">
            Instituição / setor
          </label>
          <input
            id="operador-instituicao"
            type="text"
            autoComplete="organization"
            value={instituicao}
            onChange={e => setInstituicao(e.target.value)}
            className={campoComite}
          />
        </div>
        <div className="rounded-[var(--dv-raio-sm)] bg-[var(--dv-info-fundo)] px-4 py-3 text-sm text-[var(--dv-info)]">
          Você vai concluir apenas os estandes que ainda faltam nesta cadeira. Os que o titular já avaliou aparecem travados.
        </div>
        <button type="submit" disabled={salvando} className={botaoPrimarioComite}>
          {salvando ? 'Confirmando...' : 'Confirmar e continuar'}
        </button>
      </form>
      <div className="text-center">
        <button
          type="button"
          onClick={async () => { await logout(); navigate('/comite/login', { replace: true }) }}
          className="min-h-[44px] px-3 text-sm text-[var(--dv-primaria-texto)] hover:underline"
        >
          Sair
        </button>
      </div>
    </MolduraEntradaComite>
  )
}
