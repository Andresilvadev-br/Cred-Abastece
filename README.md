# Cred Abastece

Controle de abastecimento responsivo com cadastro de contas, veículos e motoristas. Cada conta tem sua própria frota e os registros são compartilhados entre os dispositivos que entram nela.

O resumo semanal começa na segunda-feira. A média em km/L usa a distância entre o primeiro e o último registro de tanque cheio e soma os litros dos abastecimentos após o primeiro até o último, inclusive.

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
