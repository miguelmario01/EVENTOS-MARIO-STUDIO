# EVENTOS STUDIO MÁRIO — publicar só com o telemóvel

Esta versão tem todos os ficheiros numa única pasta (sem subpastas), para poderes enviá-los para o GitHub pelo navegador do telemóvel. Os nomes dos menus do GitHub e do Cloudflare podem estar ligeiramente diferentes.

## 1. Abrir o zip
Toca no ficheiro .zip no telemóvel e escolhe "Extrair" (Android: app Ficheiros; iPhone: app Ficheiros). Fica uma pasta com 24 ficheiros.

## 2. GitHub
1. Cria conta em github.com (grátis).
2. "New repository" → nome `eventos-studio-mario` → Private → Create.
3. Toca em "uploading an existing file", escolhe **todos** os ficheiros da pasta extraída e toca "Commit changes".
4. Abre `wrangler.jsonc` → ícone do lápis (editar). Deixa assim por agora e volta aqui no passo 4.

## 3. Cloudflare — base de dados
1. Cria conta em cloudflare.com (grátis). Se pedirem cartão, pára.
2. Workers & Pages → (Storage & Databases) → D1 → Create database → nome exatamente `eventos-studio`.
3. Abre a base de dados → separador Console → cola o conteúdo de `schema.sql` (abre o ficheiro no GitHub, toca "Copy raw file") → Execute.
4. Copia o **Database ID** da base de dados.

## 4. Colar o ID
No GitHub, edita `wrangler.jsonc`: troca `COLE_AQUI_O_DATABASE_ID` pelo ID copiado → Commit changes.

## 5. Cloudflare — ligar o GitHub
Workers & Pages → Create → Import a repository → escolhe `eventos-studio-mario`.
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
Toca Deploy. No fim aparece o endereço do site (`…workers.dev`).

## 6. Segredos (Settings → Variables and Secrets → tipo Secret)
- `ADMIN_EMAIL`: o teu email
- `ADMIN_PASSWORD`: palavra-passe longa e só tua
- `SESSION_SECRET`: escreve tu 40 ou mais letras e números ao acaso
Não partilhes estes valores com ninguém (nem comigo).

## 7. Testar
Abre `O-TEU-ENDERECO/admin`, entra, cria um evento, publica, abre o link do convite e faz uma confirmação de teste.
Se algum passo der erro, tira uma captura de ecrã do erro e envia-a.


## Atualização segura de uma instalação já existente

**Não execute novamente `schema.sql` numa base D1 que já contém dados.**
A atualização inclui migrações incrementais em `migrations/`. Antes de publicar:
1. Confirme que tem uma cópia de segurança D1.
2. Aplique as migrações à base existente com `npx wrangler d1 migrations apply eventos-studio --remote`.
3. Confirme no painel Cloudflare que o comando terminou sem erros.
4. Só depois publique a nova versão do Worker.

A migração `0001_safe_event_archiving.sql` acrescenta `archived_at` e um índice. Não apaga tabelas, eventos, convidados, PINs, confirmações ou check-ins. A ação de eliminar evento no painel passa a arquivá-lo logicamente, preservando os registos.
