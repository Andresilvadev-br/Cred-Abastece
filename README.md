# Cred Abastece

Aplicativo responsivo de controle de abastecimento. O painel apresenta os veículos, seus motoristas, o último abastecimento, o odômetro, a média de consumo e os totais da semana.

## Visualizar localmente

Abra a pasta do projeto no terminal e execute `python3 -m http.server 3000 --directory public`. Acesse `http://localhost:3000`.

A demonstração usa dados de exemplo. Selecione **Usar minha frota** para iniciar seus cadastros. Os dados reais ficam no navegador. Em **Configurações**, exporte ou restaure um backup JSON. A publicação no Cloudflare serve os arquivos do aplicativo e cada dispositivo mantém seus próprios registros.

O resumo semanal começa na segunda-feira. A média em km/L usa a distância entre o primeiro e o último registro de tanque cheio e soma os litros dos abastecimentos após o primeiro até o último, inclusive.

## Publicar no Cloudflare Pages

1. Envie os arquivos do projeto ao GitHub.
2. No Cloudflare, entre em **Workers & Pages** e crie um projeto **Pages** conectado ao repositório.
3. Selecione a branch de produção, use **None** como framework, deixe o comando de build vazio e informe `public` como diretório de saída.
4. Faça o deploy. Para publicação por upload direto, envie apenas os arquivos da pasta `public`.
