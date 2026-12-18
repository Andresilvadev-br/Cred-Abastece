# Cred Abastece

Controle de abastecimento responsivo com cadastro de contas, veículos e motoristas. Cada conta tem sua própria frota e os registros são compartilhados entre os dispositivos que entram nela.

O resumo semanal começa na segunda-feira. A média em km/L usa a distância entre o primeiro e o último registro de tanque cheio e soma os litros dos abastecimentos após o primeiro até o último, inclusive.

## Usar um projeto Cloudflare Workers existente

Se o painel indicar que o projeto é um Worker com arquivos estáticos, publique a versão com a API no mesmo Worker:

1. Em **Settings → Build**, mantenha a raiz do repositório, a branch de produção `main` e o comando de build vazio. Configure **Deploy command** como `npx wrangler deploy --config wrangler.worker.jsonc`. O nome no arquivo de configuração deve ser o mesmo do Worker que vai receber o deploy.
2. Em **Deployments**, publique a versão mais recente. Assim que a versão com a API estiver ativa, abra **Settings → Bindings**, selecione **Add binding → D1 database**, use o nome `DB` e escolha o banco `cred-abastece`. Salve e publique a alteração. Aplique a [migração SQL](migrations/0001_accounts.sql) no banco uma vez antes de criar a primeira conta.
3. Para preservar o vínculo em futuros deploys via Git, acrescente o bloco abaixo em `wrangler.worker.jsonc` no nível principal, ao lado de `assets`. Copie o **Database ID** no painel do banco D1. O ID identifica o banco e não concede acesso a ele. Inclua a vírgula entre os campos do JSON.

   ```json
   "d1_databases": [
     {
       "binding": "DB",
       "database_name": "cred-abastece",
       "database_id": "COLE_O_DATABASE_ID_AQUI"
     }
   ]
   ```

## Publicar no Cloudflare Pages

1. No Cloudflare, vá a **Storage & databases → D1**, crie um banco chamado `cred-abastece` e aplique o SQL de [migrations/0001_accounts.sql](migrations/0001_accounts.sql) uma vez. Use o console do banco para executar os comandos, ou rode da raiz do repositório com Wrangler autenticado:

   ```sh
   npx wrangler d1 execute cred-abastece --remote --file migrations/0001_accounts.sql
   ```

2. Em **Workers & Pages**, crie ou abra o projeto **Pages** conectado ao repositório. Use a branch `main`, framework **None**, comando de build vazio e diretório de saída `public`. Mantenha o diretório raiz na raiz do repositório para que o Cloudflare encontre `functions/`.
3. No projeto Pages, em **Settings → Bindings**, adicione um vínculo **D1 database** chamado `DB` e selecione o banco criado. Configure o vínculo no ambiente **Production**. Para testar deployments de Preview, configure um banco D1 separado para esse ambiente e aplique o mesmo SQL nele.
4. Faça um novo deploy após adicionar o vínculo. Abra o endereço do projeto e selecione **Criar conta**.

Senhas são armazenadas como hashes com salt individual. O login usa sessões de 14 dias. Esta versão não envia mensagens de confirmação de e-mail ou de redefinição de senha.

## Dados da versão anterior

Após entrar na sua conta, abra **Configurações → Importar dados deste navegador** no dispositivo e no endereço em que você usava o aplicativo anterior. A importação substitui a frota da conta após confirmação e mantém a cópia antiga no navegador. Se você mudou de endereço ou dispositivo, exporte um backup no endereço antigo e use **Restaurar backup** na conta nova.

## Desenvolvimento local

Com Node.js instalado, execute na raiz do projeto:

```sh
npx wrangler d1 execute DB --local --persist-to .wrangler/state --file migrations/0001_accounts.sql
npx wrangler pages dev public --persist-to .wrangler/state
```

Antes da primeira execução, crie `wrangler.toml` com esta configuração:

```toml
name = "cred-abastece"
pages_build_output_dir = "./public"
compatibility_date = "2025-01-01"

[[d1_databases]]
binding = "DB"
database_name = "cred-abastece-local"
database_id = "00000000-0000-4000-8000-000000000001"
```

Acesse o endereço local informado pelo Wrangler. Aplique a migração uma vez por banco local.
