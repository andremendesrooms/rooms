# Buscador André Mendes Rooms

Este diretório contém o código do projeto Sites
`appgprj_6b04245a34a48191bc126a787f91c720`, a partir da versão publicada 21
(`56db3f539b029838a48fc79df707ec7e00d732b0`). O aplicativo Next.js na raiz
do GitHub é o catálogo legado. O Sites usa um Git próprio.

## Inventário

- Importe cada lista oficial como um lote completo, em uma única transação,
  com `source_id` próprio e `official_full_list=true`. As listas legadas sem
  esse marcador continuam elegíveis. Não rotule uma mensagem parcial como
  lista completa. Um lote composto somente de registros pendentes ou inválidos
  não substitui a lista válida anterior.
- Registre alterações pontuais com `official_full_list=false`, um
  `source_id` próprio e os identificadores do imóvel. Use o ID estável do
  imóvel ou o endereço interno e o identificador de unidade. O postcode e a
  unidade servem como alternativa quando identificam exatamente um registro.
  Atualizações sem correspondência única exigem revisão na origem.
- Intercale alterações pontuais pela data da lista e pelo horário de entrada.
  Um novo lote completo estabelece a base do fornecedor. Quartos distintos
  no mesmo endereço são preservados. As ofertas sinalizadas como possíveis
  duplicidades da Lista 2 ficam bloqueadas até a Central limpar o marcador.
- `app_private.search_supplier_controls` admite desativação explícita
  usando o nome normalizado, sem acentos removidos, em `supplier_key`.
  Fornecedores de importações oficiais sem cadastro de controle são elegíveis.
  Registre uma retirada total efetiva desativando o fornecedor quando
  aplicável ou incluindo os status de encerramento na lista oficial.
- A Lista 2 continua exclusiva dos resultados de pesquisa. Confirmação sem
  data aparece como confirmada, mas só uma data conhecida serve para o filtro
  de mudança. Preço ou capacidade ausente aparece como informação a confirmar.

## Validação e publicação

1. Em um banco de validação com o esquema e as listas oficiais carregadas,
   usando uma conta autorizada a migrar, aplique a correção em uma transação.

   ```sh
   psql "$ROOMS_VALIDATION_DATABASE_URL" -X -v ON_ERROR_STOP=1 --single-transaction \
     -f supabase/catalog-functions.sql \
     -f supabase/refresh-search-inventory.sql \
     -f supabase/public-search.sql
   psql "$ROOMS_VALIDATION_DATABASE_URL" -X -v ON_ERROR_STOP=1 \
     -f tests/reconciled-inventory.sql -f tests/synchronization.sql
   psql "$ROOMS_VALIDATION_DATABASE_URL" -X -At -v ON_ERROR_STOP=1 \
     -c 'select public.read_search_inventory()' > /tmp/rooms-public-validation.json
   node tests/frontend.mjs /tmp/rooms-public-validation.json
   for file in dist/*.js; do node --check "$file" || exit; done
   ```

   Execute o teste SQL apenas em ambiente descartável. Ele deriva cenários de
   linhas oficiais e desfaz as alterações ao terminar. Valide também a RPC
   `/rest/v1/rpc/read_search_inventory` com a chave publicável do ambiente,
   e teste no navegador busca, comparação, WhatsApp e consentimento do GTM.
2. Após a aprovação, aplique os mesmos três arquivos SQL na produção em uma
   única transação e verifique a RPC com a chave publicável. Se o inventário
   ainda estiver no ponto da reconciliação, inclua `tests/reconciled-inventory.sql`
   ao final da transação para impedir a aplicação em caso de divergência.
   Se a Central já registrou novas alterações, valide os totais e casos
   atualizados da Central antes de aplicar a migração. A versão anterior
   do Sites ainda pode ler os itens elegíveis em `search_inventory_catalog`.
3. Abra o checkout do **projeto Sites existente** usando a credencial de fonte
   emitida pelo Sites. Copie `.openai/hosting.json` e `dist/` deste
   diretório para a raiz desse checkout, confira o ID no manifesto e prepare
   a versão estática conforme o fluxo do Sites. Sincronize o commit validado
   com o Git desse projeto, salve a versão usando o commit e o pacote
   correspondentes e publique a versão no mesmo projeto. Guarde a versão 21
   como referência para reversão do frontend.
4. Confira o endereço publicado atual e repita uma atualização de
   disponibilidade em ambiente de validação. O navegador consulta a RPC
   ao abrir, a cada 60 segundos e ao voltar para a aba.

Para integrar o GitHub ao fluxo do projeto atual, trate este diretório como
fonte versionada e sincronize o conteúdo aprovado para o Git do Sites existente
na etapa de publicação. Os controles do Sites consultados não ofereceram
troca do repositório de origem por um URL GitHub. A sincronização acima
é explícita. Alterações somente no inventário já entram pelo Supabase.
