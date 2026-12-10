# EVENTOS STUDIO MÁRIO — atualização incremental

Esta entrega parte do ZIP recebido e mantém a arquitetura React + TypeScript + Vite + Cloudflare Workers + D1.

## Alterações incluídas nesta etapa

- A ação de eliminar um evento passou a arquivá-lo (`archived_at`) em vez de apagar o evento e os convidados. Os PINs, RSVPs e check-ins ficam preservados.
- Os eventos arquivados deixam de aparecer no site público e nas listagens/estatísticas de eventos ativos.
- Cada convite pode guardar uma animação: envelope, revelação cinematográfica, zoom, fade, brilho dourado ou cortinas.
- As animações respeitam `prefers-reduced-motion`.
- Convites públicos ganharam ações de WhatsApp, copiar link e partilha nativa do dispositivo.
- Foi acrescentado um Verificador do Sistema com consultas reais à D1, tabelas principais, Assets e presença de configurações. Serviços ainda não configurados são apresentados como avisos, não como testes aprovados.
- Foram acrescentadas migrações D1 incrementais.

## Preservação dos dados — obrigatório

1. A cópia de segurança D1 deve ser mantida.
2. **Não executar novamente `schema.sql` na base de dados de produção.**
3. Antes de publicar o Worker atualizado, executar `npm run db:migrate:remote`.
4. Confirmar que as migrações `0001_safe_event_archiving.sql` e `0002_invitation_animation.sql` foram aplicadas sem erros.
5. Só depois executar a publicação do Worker.

As migrações apenas acrescentam colunas/índices. Não apagam nem recriam tabelas e não removem eventos ou convidados.

## O que ainda depende de configuração externa

- Upload real de imagens via R2: requer criar o bucket e ligar o binding ao Worker; não está ativado nesta entrega.
- MÁRIO AI: requer escolher o fornecedor, configurar uma chave secreta e implementar/validar chamadas reais.
- Pagamentos: requer documentação comercial e técnica válida, credenciais de comerciante, webhooks e testes de transação. Nenhum pagamento é considerado ativo nesta entrega.
- A compilação final ainda precisa de ser executada num ambiente com dependências npm instaláveis. A tentativa de instalar dependências neste ambiente terminou por timeout; não se afirma que o build passou.

## Verificações efetuadas

- As duas migrações foram executadas numa base SQLite de teste construída a partir de `schema.sql`.
- Foi criado um evento e um convidado de teste antes das migrações; ambos continuaram presentes depois da aplicação.
- Nenhum acesso foi feito à base D1 de produção e nenhum segredo foi alterado.
