import PainelModulo1 from '@/pages/PainelModulo1';
import HubProgramas from '@/pages/HubProgramas';
import PibicJr from '@/pages/PibicJr';
import SelecaoM1 from '@/pages/SelecaoM1';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from '@/components/layout/Layout'
import { AvisosDoSistema } from '@/components/AvisosDoSistema'
import { Dashboard } from '@/pages/Dashboard'
import { Edicoes } from '@/pages/Edicoes'
import { Avaliacoes } from '@/pages/Avaliacoes'
import { Equipes } from '@/pages/Equipes'
import { Contratos } from '@/pages/Contratos'
import { Bolsistas } from '@/pages/Bolsistas'
import { Financeiro } from '@/pages/Financeiro'
import { GestaoCnds } from '@/pages/GestaoCnds'
import { Historico } from '@/pages/Historico'
import { Acervo } from '@/pages/admin/Acervo'
import { AcervoProjetos } from '@/pages/admin/acervo/AcervoProjetos'
import { AcervoOrientadores } from '@/pages/admin/acervo/AcervoOrientadores'
import { AcervoBolsistas } from '@/pages/admin/acervo/AcervoBolsistas'
import { AcervoInscritos } from '@/pages/admin/acervo/AcervoInscritos'
import { AcervoDocumentosDisponiveis } from '@/pages/admin/acervo/AcervoDocumentosDisponiveis'
import { Classificacao } from '@/pages/Classificacao'
import { HomeAdmin } from '@/pages/admin/HomeAdmin'
import { ConvocacaoRecurso } from '@/pages/admin/ConvocacaoRecurso'
import { PainelConsolidadoRecurso } from '@/pages/admin/PainelConsolidadoRecurso'
import { DecisaoFinalRecurso } from '@/pages/admin/DecisaoFinalRecurso'
import { SubstituicoesPainel } from '@/pages/admin/SubstituicoesPainel'
import { Importacao } from '@/pages/Importacao'
import { LoginInscricao } from '@/pages/inscricao/LoginInscricao'
import { FormularioInscricao } from '@/pages/inscricao/FormularioInscricao'
import { ConfirmacaoInscricao } from '@/pages/inscricao/ConfirmacaoInscricao'
import { FichaInscricao } from '@/pages/candidato/FichaInscricao'
import { RedefinirSenha } from '@/pages/inscricao/RedefinirSenha'
import { ConfiguracaoInscricao } from '@/pages/admin/ConfiguracaoInscricao'
import { ClassificacaoAdmin } from '@/pages/admin/Classificacao'
import { AvaliadorProvider, useAvaliador } from '@/contexts/AvaliadorContext'
import { LoginAvaliador } from '@/pages/avaliador/LoginAvaliador'
import { ProjetosAvaliador } from '@/pages/avaliador/ProjetosAvaliador'
import { FichaAvaliacao } from '@/pages/avaliador/FichaAvaliacao'
import { RespostaRecursoAvaliador } from '@/pages/avaliador/RespostaRecursoAvaliador'
import { RedefinirSenhaAvaliador } from '@/pages/avaliador/RedefinirSenhaAvaliador'
import { OrientadorProvider, useOrientador } from '@/contexts/OrientadorContext'
import { LoginCandidato } from '@/pages/candidato/LoginCandidato'
import { MeusRecursos } from '@/pages/candidato/MeusRecursos'
import { RecursoWizard } from '@/pages/candidato/RecursoWizard'
import { PortalOrientadorProvider } from '@/contexts/PortalOrientadorContext'
import { LoginOrientador } from '@/pages/orientador/LoginOrientador'
import { RedefinirSenhaOrientador } from '@/pages/orientador/RedefinirSenhaOrientador'
import { OrientadorDashboard } from '@/pages/orientador/OrientadorDashboard'
import { OrientadorDados } from '@/pages/orientador/OrientadorDados'
import { OrientadorMeusDados } from '@/pages/orientador/OrientadorMeusDados'
import { OrientadorBolsistas } from '@/pages/orientador/OrientadorBolsistas'
import { OrientadorDocumentos } from '@/pages/orientador/OrientadorDocumentos'
import { RelatorioMensal } from '@/pages/orientador/RelatorioMensal'
import { VideosAcompanhamento } from '@/pages/orientador/VideosAcompanhamento'
import { OrientadorSubstituicao } from '@/pages/orientador/OrientadorSubstituicao'
import { ConviteSubstituicaoOrientador } from '@/pages/convite-substituicao-orientador/ConviteSubstituicaoOrientador'
import ContratosPainel from '@/pages/admin/m2/ContratosPainel'
import ContratoDetalhe from '@/pages/admin/m2/ContratoDetalhe'
import SuperpainelM2 from '@/pages/admin/m2/SuperpainelM2'
import BolsistaDetalhe from '@/pages/admin/m2/BolsistaDetalhe'
import { PortalEntrada } from '@/pages/PortalEntrada'
import { LoginSecretaria } from '@/pages/LoginSecretaria'
import { RedefinirSenhaSecretaria } from '@/pages/RedefinirSenhaSecretaria'
import { GerenciarUsuariosOrientadores } from '@/pages/admin/GerenciarUsuariosOrientadores'
import { Inscritos } from '@/pages/admin/Inscritos'
import { RelatoriosMensais } from '@/pages/admin/RelatoriosMensais'
import { RelatorioNRH } from '@/pages/admin/RelatorioNRH'
import { VideosAcompanhamento as VideosAcompanhamentoAdmin } from '@/pages/admin/VideosAcompanhamento'
import { AvaliacaoComite } from '@/pages/admin/AvaliacaoComite'
import { SecretariaAuthProvider } from '@/contexts/SecretariaAuthContext'
import { RequireAcessoSecretaria } from '@/components/RequireAcessoSecretaria'
import { RequireAcessoOrientador } from '@/components/RequireAcessoOrientador'
import { ComiteProvider } from '@/contexts/ComiteContext'
import { RequireAcessoComite } from '@/components/RequireAcessoComite'
import { LoginComite } from '@/pages/comite/LoginComite'
import { IdentificacaoSuplente } from '@/pages/comite/IdentificacaoSuplente'
import { MeusEstandes } from '@/pages/comite/MeusEstandes'
import { FichaEstande } from '@/pages/comite/FichaEstande'
import { FormularioPesquisa } from '@/pages/pesquisa-banheiros/FormularioPesquisa'
import { LoginPesquisa, RedefinirSenhaPesquisa, RequireAcessoPesquisa } from '@/pages/pesquisa-banheiros/AcessoPesquisa'
import { PainelPesquisa, FichaPesquisa, RelatorioPesquisa } from '@/pages/pesquisa-banheiros/PainelPesquisa'

function ProtectedAvaliador({ children }) {
  const { avaliador, loading } = useAvaliador()
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-gray-400 text-sm">Verificando acesso...</p>
      </div>
    )
  }
  if (!avaliador) return <Navigate to="/avaliador/login" replace />
  return children
}

function ProtectedCandidato({ children }) {
  const { orientador, loading } = useOrientador()
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <p className="text-gray-400 text-sm">Verificando acesso...</p>
      </div>
    )
  }
  if (!orientador) return <Navigate to="/candidato/login" replace />
  return children
}

function App() {
  return (
    <BrowserRouter>
      {/* Avisos do sistema: versão nova disponível e convite para instalar o aplicativo */}
      <AvisosDoSistema />
      <Routes>
        {/* Ficha pública de inscrição, por programa */}
        <Route path="/pibic-jr/inscricao" element={<FichaInscricao slug="pibic-jr" />} />
        <Route path="/profic-jr/inscricao" element={<FichaInscricao slug="profic-jr" />} />
        {/* redirect de URL antiga — apontava direto para a inscrição do PIBIC Jr */}
        <Route path="/inscricao" element={<Navigate to="/pibic-jr/inscricao" replace />} />
        <Route path="/redefinir-senha" element={<RedefinirSenha />} />
        {/* Convite público de substituição de orientador — o substituto cria
            login próprio e preenche seus dados aqui, sem precisar de acesso
            prévio ao sistema (ver OrientadorSubstituicao.jsx, que gera o link). */}
        <Route path="/convite-substituicao-orientador/:token" element={<ConviteSubstituicaoOrientador />} />
        {/* Fluxo legado de inscrição */}
        <Route path="/inscricao/login" element={<LoginInscricao />} />
        <Route path="/inscricao/formulario" element={<FormularioInscricao />} />
        <Route path="/inscricao/confirmacao" element={<ConfirmacaoInscricao />} />
        {/* Portal de avaliadores */}
        <Route path="/avaliador/*" element={
          <AvaliadorProvider>
            <Routes>
              <Route path="login" element={<LoginAvaliador />} />
              <Route path="redefinir-senha" element={<RedefinirSenhaAvaliador />} />
              <Route path="projetos" element={<ProtectedAvaliador><ProjetosAvaliador /></ProtectedAvaliador>} />
              <Route path="projeto/:avaliacaoId" element={<ProtectedAvaliador><FichaAvaliacao /></ProtectedAvaliador>} />
              <Route path="recurso/:ccId" element={<ProtectedAvaliador><RespostaRecursoAvaliador /></ProtectedAvaliador>} />
              <Route path="*" element={<Navigate to="login" replace />} />
            </Routes>
          </AvaliadorProvider>
        } />
        {/* Portal do orientador — equipe e documentos */}
        <Route path="/orientador/*" element={
          <PortalOrientadorProvider>
            <Routes>
              <Route path="login" element={<LoginOrientador />} />
              <Route path="painel" element={<RequireAcessoOrientador><OrientadorDashboard /></RequireAcessoOrientador>} />
              <Route path="dashboard" element={<RequireAcessoOrientador><OrientadorDashboard /></RequireAcessoOrientador>} />
              <Route path="dados" element={<RequireAcessoOrientador><OrientadorDados /></RequireAcessoOrientador>} />
              <Route path="meus-dados" element={<RequireAcessoOrientador><OrientadorMeusDados /></RequireAcessoOrientador>} />
              {/* "equipe" foi desativada em 09/09/2026 — cadastrava bolsista e
                  documentos num esquema de campos antigo e paralelo, que a
                  Secretaria não conseguia enxergar. Toda a função dela já
                  existe, mais completa, em "bolsistas". Link antigo cai no
                  catch-all abaixo (redireciona pro login), sem quebrar nada. */}
              <Route path="bolsistas" element={<RequireAcessoOrientador><OrientadorBolsistas /></RequireAcessoOrientador>} />
              <Route path="relatorio-mensal" element={<RequireAcessoOrientador><RelatorioMensal /></RequireAcessoOrientador>} />
              <Route path="videos" element={<RequireAcessoOrientador><VideosAcompanhamento /></RequireAcessoOrientador>} />
              <Route path="documentos" element={<RequireAcessoOrientador><OrientadorDocumentos /></RequireAcessoOrientador>} />
              <Route path="substituicao" element={<RequireAcessoOrientador><OrientadorSubstituicao /></RequireAcessoOrientador>} />
              <Route path="*" element={<Navigate to="login" replace />} />
            </Routes>
          </PortalOrientadorProvider>
        } />
        {/* Alias de entrada — landing linka pra cá; abre o login do orientador */}
        <Route path="/login/orientador" element={
          <PortalOrientadorProvider>
            <LoginOrientador />
          </PortalOrientadorProvider>
        } />
        <Route path="/login/orientador/redefinir-senha" element={<RedefinirSenhaOrientador />} />
        {/* Portal do candidato — recursos */}
        <Route path="/candidato/*" element={
          <OrientadorProvider>
            <Routes>
              <Route path="login" element={<LoginCandidato />} />
              <Route path="meus-recursos" element={<ProtectedCandidato><MeusRecursos /></ProtectedCandidato>} />
              <Route path="recurso/:projetoId" element={<ProtectedCandidato><RecursoWizard /></ProtectedCandidato>} />
              <Route path="*" element={<Navigate to="login" replace />} />
            </Routes>
          </OrientadorProvider>
        } />
        {/* Comitê Avaliador — avaliação dos estandes pelo celular (encerramento
            do PIBIC Jr). O QR Code de cada estande aponta para /comite/estande/:projetoId. */}
        <Route path="/comite/*" element={
          <ComiteProvider>
            <Routes>
              <Route path="login" element={<LoginComite />} />
              <Route path="identificacao" element={<RequireAcessoComite identificacao><IdentificacaoSuplente /></RequireAcessoComite>} />
              <Route index element={<RequireAcessoComite><MeusEstandes /></RequireAcessoComite>} />
              <Route path="estande/:projetoId" element={<RequireAcessoComite><FichaEstande /></RequireAcessoComite>} />
              <Route path="*" element={<Navigate to="/comite" replace />} />
            </Routes>
          </ComiteProvider>
        } />
        {/* Portal de entrada institucional */}
        <Route path="/" element={<PortalEntrada />} />
        {/* Login da Secretaria executiva */}
        <Route path="/login/secretaria" element={
          <SecretariaAuthProvider>
            <LoginSecretaria />
          </SecretariaAuthProvider>
        } />
        <Route path="/login/secretaria/redefinir-senha" element={<RedefinirSenhaSecretaria />} />
        {/* Pesquisa Banheiros Públicos (CDTIV) — formulário público com código de acesso
            e painel da equipe (Secretaria ou modulo_acesso 'pesquisa-banheiros') */}
        <Route path="/pesquisa-banheiros" element={<FormularioPesquisa />} />
        <Route path="/login/pesquisa-banheiros" element={<LoginPesquisa />} />
        <Route path="/login/pesquisa-banheiros/redefinir-senha" element={<RedefinirSenhaPesquisa />} />
        <Route path="/pesquisa-banheiros/painel" element={<RequireAcessoPesquisa><PainelPesquisa /></RequireAcessoPesquisa>} />
        <Route path="/pesquisa-banheiros/painel/ficha/:id" element={<RequireAcessoPesquisa><FichaPesquisa /></RequireAcessoPesquisa>} />
        <Route path="/pesquisa-banheiros/painel/relatorio" element={<RequireAcessoPesquisa><RelatorioPesquisa /></RequireAcessoPesquisa>} />
        {/* Hub de programas */}
        <Route path="/hub" element={<HubProgramas />} />
        {/* Programas — visão geral e módulos.
            Rotas explícitas por slug (em vez de /:programa) para não colidir
            em especificidade com o catch-all /* da área administrativa mais
            abaixo, que hospeda /edicoes, /avaliacoes, /contratos etc. */}
        <Route path="/pibic-jr" element={<PibicJr slug="pibic-jr" />} />
        <Route path="/pibic-jr/selecao" element={<SelecaoM1 slug="pibic-jr" />} />
        <Route path="/profic-jr" element={<PibicJr slug="profic-jr" />} />
        <Route path="/profic-jr/selecao" element={<SelecaoM1 slug="profic-jr" />} />
        {/* redirect de URL antiga */}
        <Route path="/painel" element={<Navigate to="/pibic-jr" replace />} />
        {/* Área administrativa — restrita à Secretaria executiva */}
        <Route
          path="/*"
          element={
            <SecretariaAuthProvider>
              <RequireAcessoSecretaria>
                <Layout>
                  <Routes>
                    <Route path="/admin/painel" element={<Dashboard />} />
                    <Route path="/edicoes" element={<Edicoes />} />
                    <Route path="/admin/acervo" element={<Acervo />} />
                    <Route path="/admin/acervo/:edicaoId" element={<Navigate to="projetos" replace />} />
                    <Route path="/admin/acervo/:edicaoId/projetos" element={<AcervoProjetos />} />
                    <Route path="/admin/acervo/:edicaoId/orientadores" element={<AcervoOrientadores />} />
                    <Route path="/admin/acervo/:edicaoId/bolsistas" element={<AcervoBolsistas />} />
                    <Route path="/admin/acervo/:edicaoId/inscritos" element={<AcervoInscritos />} />
                    <Route path="/admin/acervo/:edicaoId/documentos-disponiveis" element={<AcervoDocumentosDisponiveis />} />
                    {/* Órfãs — não linkadas em nenhum menu hoje (verificado via grep),
                        mantidas na URL antiga em vez de migradas para não adivinhar intenção. */}
                    <Route path="/equipes" element={<Equipes />} />
                    <Route path="/contratos" element={<Contratos />} />
                    <Route path="/importacao" element={<Importacao />} />
                    <Route path="/admin" element={<HomeAdmin />} />
                    <Route path="/admin/classificacao" element={<ClassificacaoAdmin />} />
                    <Route path="/admin/configuracao-inscricao" element={<ConfiguracaoInscricao />} />
                    <Route path="/admin/relatorio-nrh" element={<RelatorioNRH />} />
                    {/* Redirects de compatibilidade — URLs antigas linkadas em favoritos/e-mails
                        continuam funcionando, apontando para o programa/edição padrão. */}
                    <Route path="/inscritos" element={<Navigate to="/admin/pibic-jr/2026/inscritos" replace />} />
                    <Route path="/avaliacoes" element={<Navigate to="/admin/pibic-jr/2026/avaliacoes" replace />} />
                    <Route path="/classificacao" element={<Navigate to="/admin/pibic-jr/2026/classificacao" replace />} />
                    <Route path="/recursos" element={<Navigate to="/admin/pibic-jr/2026/recursos" replace />} />
                    <Route path="/bolsistas" element={<Navigate to="/admin/pibic-jr/2026/bolsistas" replace />} />
                    <Route path="/financeiro" element={<Navigate to="/admin/pibic-jr/2026/financeiro" replace />} />
                    <Route path="/historico" element={<Navigate to="/admin/pibic-jr/2026/historico" replace />} />
                    <Route path="/admin/gerenciar-usuarios-orientadores" element={<Navigate to="/admin/pibic-jr/2026/orientadores" replace />} />
                    <Route path="/admin/relatorios-mensais" element={<Navigate to="/admin/pibic-jr/2026/relatorios-mensais" replace />} />
                    {/* Generalizado por :programa — 4+ segmentos, não colide com
                        as rotas admin de 1-2 segmentos acima. URLs antigas
                        /admin/pibic-jr/:ano/... continuam funcionando (programa="pibic-jr"). */}
                    <Route path="/admin/:programa/:ano/painel" element={<PainelModulo1 />} />
                    <Route path="/admin/:programa/:ano/configuracao" element={<ConfiguracaoInscricao />} />
                    <Route path="/admin/:programa/:ano/inscritos" element={<Inscritos />} />
                    <Route path="/admin/:programa/:ano/avaliacoes" element={<Avaliacoes />} />
                    <Route path="/admin/:programa/:ano/orientadores" element={<GerenciarUsuariosOrientadores />} />
                    <Route path="/admin/:programa/:ano/relatorios-mensais" element={<RelatoriosMensais />} />
                    <Route path="/admin/:programa/:ano/videos-acompanhamento" element={<VideosAcompanhamentoAdmin />} />
                    <Route path="/admin/:programa/:ano/avaliacao-comite" element={<AvaliacaoComite />} />
                    <Route path="/admin/:programa/:ano/classificacao" element={<Classificacao />} />
                    <Route path="/admin/:programa/:ano/recursos" element={<ConvocacaoRecurso />} />
                    <Route path="/admin/:programa/:ano/recursos/:recursoId/painel" element={<PainelConsolidadoRecurso />} />
                    <Route path="/admin/:programa/:ano/recursos/:recursoId/decisao" element={<DecisaoFinalRecurso />} />
                    <Route path="/admin/:programa/:ano/bolsistas" element={<Bolsistas />} />
                    <Route path="/admin/:programa/:ano/substituicoes" element={<SubstituicoesPainel />} />
                    <Route path="/admin/:programa/:ano/financeiro" element={<Financeiro />} />
                    <Route path="/admin/:programa/:ano/cnds" element={<GestaoCnds />} />
                    <Route path="/admin/:programa/:ano/historico" element={<Historico />} />
                    <Route path="/admin/:programa/:ano/m2" element={<SuperpainelM2 />} />
                    <Route path="/admin/:programa/:ano/m2/bolsista/:bolsistaId" element={<BolsistaDetalhe />} />
                    <Route path="/admin/:programa/:ano/m2/contratos" element={<ContratosPainel />} />
                    <Route path="/admin/:programa/:ano/m2/contratos/:projetoId" element={<ContratoDetalhe />} />
                  </Routes>
                </Layout>
              </RequireAcessoSecretaria>
            </SecretariaAuthProvider>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}

export default App
