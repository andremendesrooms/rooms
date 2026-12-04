# Homologação da vitrine André Mendes Rooms

## Diagnóstico em 3 de dezembro de 2026

O endereço público informado na Netlify retornou HTTP 200. O título, a abertura e as seções de destaques e novidades coincidem com a versão antiga da `main`. A página vinculava dez imóveis e `/admin/login` retornou HTTP 404. O Supabase informado para produção tem zero registros no catálogo público do site. O projeto, o domínio comercial, o commit implantado e a configuração da Netlify precisam ser confirmados na área administrativa da hospedagem.

A branch `painel-admin` já contém o site Next.js, seis idiomas, painel com autenticação e RLS, ações de publicação, WhatsApp, ordenação de galeria e índice do Drive. Em produção, `properties_public` é uma tabela de projeção atualizada por gatilho. Os cinco registros em `properties` estão ocultos, inativos, com validação incompleta e sem endereço interno. `property_photos` e o bucket legado estão vazios.

| Indicador | Total verificado |
| --- | ---: |
| Anúncios consultáveis | 205 |
| Disponibilidade imediata | 137 |
| Disponibilidade futura cadastrada | 68 |
| Anúncios da Lista 2 ativos no buscador | 0 |
| Anúncios com fotos verificadas e autorizadas para o site | 0 |
| Anúncios sem fotos verificadas para o site | 205 |
| Referências da Viviane no banco marcadas como provenientes de PDF | 42 |

O Drive pôde ser consultado pelo conector. A raiz contém 13 pastas. O índice no banco cobre 16 pastas em níveis internos, cinco marcadas como correspondência exata histórica, quatro só por postcode, duas ambíguas e cinco sem registro correspondente. A inspeção das cinco históricas no Drive confirmou 81 imagens e dois vídeos. Os 81 registros de imagens estão pendentes no banco. Duas pastas históricas, com 37 imagens, têm candidato na lista atual por fornecedor, postcode e unidade. Falta validar o endereço interno e o conteúdo das fotos de ambas. A quantidade de imóveis com fotos ainda não indexadas no restante do Drive permanece indeterminada.

## Banco e acesso da vitrine

A migração `20261203042652_live_website_catalog.sql` adiciona autorização explícita ao imóvel, endereço confirmado à pasta e identificação, validação e ordenação à mídia. A vitrine lê `website_live_catalog` pelo servidor e os binários passam por `/api/catalogo/fotos/[id]`. A rota verifica novamente a disponibilidade e a autorização antes de ler o bucket privado `website-property-images`.

A projeção usa o reconciliador existente. Ele atualiza o catálogo em resposta a alterações do inventário importado e dos controles de fornecedores. O identificador de importação localiza a linha vigente. A ligação à mídia usa o imóvel administrativo persistente e exige fornecedor, postcode completo, endereço e unidade compatíveis com a pasta aprovada. Identidade ausente, concorrente ou divergente fica fora. Para a Viviane, as referências de caminhada, área e região da vitrine vêm da tabela geográfica com fonte PDF. A atualização da lista mantém os preços e a disponibilidade atualizados na vitrine.

A migração também fecha a leitura pública das tabelas legadas de catálogo e fotos. O painel conserva acesso à galeria legada conforme seu papel. A galeria legada é independente do bucket privado usado pela nova vitrine. A Lista 2 continua desativada e a publicação do buscador permanece independente.

## Homologação e publicação

1. Confirme no painel da Netlify o projeto, o domínio comercial, o repositório, a branch de produção e as variáveis de cada contexto. Registre o deploy corrente para recuperação. O acesso administrativo à Netlify e um projeto Supabase de staging ainda precisam ser disponibilizados para a homologação ponta a ponta.
2. Em staging, valide as migrações existentes e as dependências do reconciliador. Aplique a migração desta branch. Configure a URL, a chave pública e as credenciais de servidor de staging no cofre do Deploy Preview. Restrinja a prévia aos responsáveis pela homologação.
3. Compartilhe a pasta do Drive com a identidade de automação em leitura, mantendo o compartilhamento atual. Confira cadastro completo, endereço, unidade, origem e conteúdo das imagens e autorização comercial. Registre o endereço validado na pasta. Quando a origem e a associação estiverem confirmadas, rode o importador em staging para transferir mídias identificadas individualmente ao bucket privado. Registre `website_verified_at` após revisar cada imagem e `website_sort_order` para ordenar a galeria. Use o painel para autorizar o imóvel.
4. Homologue um anúncio real e autorizado. Verifique filtro, preço, data, ordem das fotos, ausência de endereço e fornecedor, idiomas e link do WhatsApp. Repita com uma lista substituta e com imóvel reservado, alugado ou unidade alterada. Consulte a URL antiga da foto e confirme HTTP 404 após retirar o anúncio. Confira que o bucket privado e as projeções protegidas rejeitam acesso anônimo. Verifique a Lista 2 e as referências do PDF.
5. Com a aprovação da homologação, faça a integração à `main` e coordene o deploy com a migração de produção. A versão anterior depende da leitura anônima do catálogo legado. O cronograma deve prever a curta janela entre a migração e o deploy ou separar em uma etapa de preparação e outra de fechamento da leitura legada. Use o WhatsApp comercial no contexto de produção. Ative `ENABLE_WEBSITE_GTM=1` somente depois de validar o contêiner GTM-5QZ9FT6Z e sua configuração de consentimento no domínio oficial.
6. Se houver falha na virada, mantenha a nova vitrine fora de produção e restaure o deploy anterior conforme o estado do banco. A reabertura da leitura legada exige revisão prévia dos registros e das permissões de fotos, pois ela afeta o catálogo público antigo.

## Cobertura local

A prévia Cloud lê somente as opções públicas do inventário. Ela mantém a vitrine sem fotos enquanto o cruzamento depende de endereço e autorização e desabilita administração, analytics e envios de teste. O ensaio da migração usou PostgreSQL local e dados sintéticos exclusivamente nas asserções, sem arquivos de imagem fictícios na vitrine. A versão do Next.js foi atualizada de 16.4.3 para 16.5.0 após o alerta de segurança do registro npm. A publicação e o ensaio de importação de imagens reais dependem da homologação com staging e da aprovação dos vínculos.
