# Atlas

Projeto acadêmico para dar visibilidade a autores emergentes na área da literatura.

## PostgreSQL local

1. No pgAdmin, crie um banco vazio chamado **bdatlas**. Use como proprietário a role que aplicará a migração.
2. Abra o arquivo .env na raiz do projeto. Em DATABASE_URL, ajuste o usuário, a senha, o host e a porta conforme seu PostgreSQL. Se o arquivo estiver ausente, copie .env.example e gere um segredo para JWT_SECRET com o comando abaixo.
3. Instale as dependências, aplique o esquema e inicie a aplicação.

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
npm ci
npm run db:migrate
npm start
```

Para preencher DATABASE_URL manualmente, use o formato postgresql://USUARIO:SENHA@127.0.0.1:5432/bdatlas. Codifique caracteres reservados nas credenciais, como @ → %40 e # → %23. Abra http://localhost:3000. A porta alternativa é npm run start:3001.

## Render

Crie o Render Postgres e o Web Service na mesma região. Configure o serviço web com estes valores.

| Configuração | Valor |
| --- | --- |
| Build Command | `npm ci` |
| Start Command | `npm run db:migrate && npm start` |
| DATABASE_URL | Internal Database URL do Render Postgres |
| JWT_SECRET | Segredo aleatório exclusivo da produção |
| NODE_ENV | `production` |
| CATALOG_ADMIN_IDS | IDs de leitores administradores, separados por vírgula, quando aplicável |

O serviço usa a variável PORT definida pelo Render. O esquema em BdAtlas/postgresql.sql pode ser aplicado novamente. Em produção, o servidor exige PostgreSQL e autentica leitores cadastrados nesse banco. O catálogo de referência em books_fallback.json continua disponível para consulta.

## Dados existentes

BdAtlas/BDAtlas.sql e BdAtlas/CONSULTAS.sql são os scripts históricos da base SQL Server. O comando db:migrate prepara a estrutura PostgreSQL. Para trazer registros históricos, exporte e importe os dados preservando os IDs e ajuste as sequências de genero, autor, obra e rascunho após a importação. Para permitir a leitura, curtida e anotações em uma obra do catálogo de referência, cadastre ou importe sua linha em obra no PostgreSQL.

## Desenvolvimento

Execute npm test para rodar os testes. Localmente, as operações compatíveis com contingência mantêm o fallback em JSON. As transações PostgreSQL usam isolamento SERIALIZABLE.
