-- supabase/substituicao_orientador_ajustes.sql
--
-- Substituição de orientador: o banco passa a seguir o PROJETO.
-- (Caso de referência: PIBIC26-009, Vívian → Mylenna, 19/11/2026.)
--
-- *** PARA REVISÃO — NÃO FOI EXECUTADO. ***
-- Rodar no SQL Editor do Supabase, um bloco por vez (cada bloco é
-- independente e está numa transação própria).
--
-- Nada aqui altera dados gravados (contratos, parcelas, relatórios): só
-- política de acesso, a função do painel DINOV e uma restrição de unicidade.


-- ═══════════════════════════════════════════════════════════════════════
-- B1 — Orientador LÊ os relatórios mensais do projeto que orienta hoje
-- ═══════════════════════════════════════════════════════════════════════
-- Hoje a única política do orientador em relatorio_mensal
-- (orientador_gerencia_proprio_relatorio_mensal) libera só as linhas com o
-- próprio orientador_id. Quem assume por substituição não enxerga os
-- relatórios que o antecessor enviou e o portal mostra esses ciclos como
-- pendentes.
--
-- Esta política é SÓ DE LEITURA (FOR SELECT) e soma-se à existente
-- (políticas permissivas se combinam com OR). Gravar/alterar continua
-- restrito aos relatórios do próprio orientador — o relatório enviado pela
-- Vívian continua no nome dela e a Mylenna não consegue editá-lo.
--
-- O orientador substituído (Vívian) não ganha nada aqui: o projeto já não
-- aponta para ela, então ela continua vendo só os próprios relatórios.

begin;

create policy orientador_le_relatorios_do_proprio_projeto
  on public.relatorio_mensal
  for select
  using (
    projeto_id in (
      select p.id
        from public.projeto p
        join public.orientador o on o.id = p.orientador_id
       where o.auth_user_id = auth.uid()
    )
  );

commit;

-- Conferência (como Mylenna logada, no portal): os ciclos 1–4 do
-- PIBIC26-009 aparecem como entregues. Pelo SQL Editor:
--   select policyname, cmd from pg_policies
--    where schemaname = 'public' and tablename = 'relatorio_mensal';


-- ═══════════════════════════════════════════════════════════════════════
-- B2 — painel_dinov: parcelas de orientador ligadas ao projeto pelo contrato
-- ═══════════════════════════════════════════════════════════════════════
-- No bloco de pagamentos, a parcela de orientador só entra quando
--   exists (select 1 from pv where pv.orientador_id = x.orientador_id)
-- ou seja, quando quem recebeu é o orientador ATUAL do projeto. As parcelas
-- dos ciclos 1–4 pagas à Vívian somem do painel (total pago menor).
--
-- Troca por: a parcela pertence a um contrato de projeto selecionado da
-- edição —
--   exists (select 1 from public.contrato c join pv on pv.id = c.projeto_id
--            where c.id = x.contrato_id)
-- Conferido em 27/11/2026: as 451 parcelas (400 de bolsista, 51 de
-- orientador) têm contrato_id preenchido.
--
-- Para não reescrever à mão as ~150 linhas da função (e arriscar mudar
-- outra coisa sem querer), o bloco abaixo lê a definição atual, troca
-- EXATAMENTE esse trecho e recria a função. Se o trecho não estiver lá
-- exatamente uma vez, aborta sem mudar nada. CREATE OR REPLACE mantém dono
-- e permissões (GRANTs) da função.

begin;

do $$
declare
  v_def   text;
  v_antes constant text := 'exists (select 1 from pv where pv.orientador_id = x.orientador_id)';
  v_depois constant text := 'exists (select 1 from public.contrato c join pv on pv.id = c.projeto_id where c.id = x.contrato_id)';
  v_qtd   int;
begin
  select pg_get_functiondef('public.painel_dinov(integer)'::regprocedure) into v_def;

  v_qtd := (length(v_def) - length(replace(v_def, v_antes, ''))) / length(v_antes);
  if v_qtd <> 1 then
    raise exception 'painel_dinov: esperava 1 ocorrência do trecho antigo, encontrei %. Nada foi alterado.', v_qtd;
  end if;

  execute replace(v_def, v_antes, v_depois);
end $$;

commit;

-- Conferência: o total pago do PIBIC Jr 2026 no painel passa a incluir as
-- parcelas de orientador da Vívian (ciclos 1–3 pagas, ciclo 4 solicitada).
--   select (painel_dinov(2026) -> 'pibic_jr' -> 'pagamentos' -> 'total_valor_pago');
--   select position('c.id = x.contrato_id' in
--          pg_get_functiondef('public.painel_dinov(integer)'::regprocedure)) > 0;


-- ═══════════════════════════════════════════════════════════════════════
-- B3 — No máximo um relatório por projeto e ciclo
-- ═══════════════════════════════════════════════════════════════════════
-- A unicidade atual é (orientador_id, ciclo_id): com dois orientadores no
-- mesmo projeto, o banco aceitaria dois relatórios do mesmo ciclo. A tela
-- do portal já impede isso (rascunho de outro orientador fica só para
-- consulta); esta restrição garante a regra no banco.
--
-- Conferido em 27/11/2026: não há nenhum par (projeto_id, ciclo_id)
-- repetido. Linhas com projeto_id ou ciclo_id nulos não são afetadas
-- (nulos não colidem em UNIQUE). A restrição antiga continua — o upsert do
-- portal (onConflict: orientador_id,ciclo_id) depende dela.

begin;

-- Se esta consulta devolver alguma linha, NÃO rode o ALTER abaixo — há
-- duplicatas para resolver primeiro.
--   select projeto_id, ciclo_id, count(*) from public.relatorio_mensal
--    where projeto_id is not null and ciclo_id is not null
--    group by 1, 2 having count(*) > 1;

alter table public.relatorio_mensal
  add constraint relatorio_mensal_projeto_ciclo_uniq unique (projeto_id, ciclo_id);

commit;
