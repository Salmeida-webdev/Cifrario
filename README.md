# Cifrário

Aplicação demonstrativa de conciliação financeira, contas a pagar e receber, fluxo de caixa, aprovações e relatórios. O cenário contém dados fictícios e serve para demonstração de interface e de processos; não conecte contas bancárias ou dados reais.

## Arquitetura

- **Interface:** React/Vinext no Netlify.
- **API e sessão:** Cloudflare Worker, isolado da interface.
- **Persistência:** Cloudflare D1 com esquema versionado em `drizzle/`.
- **Login interno:** senha única configurada como segredo no Worker; a senha e a chave de sessão nunca devem ser colocadas no repositório.
- **Proteção da interface:** Edge Function no Netlify gera um nonce CSP por resposta HTML e o adiciona aos scripts locais. Scripts de terceiros sem nonce são bloqueados.

## Executar localmente

Requer Node.js 22.13 ou posterior.

```sh
npm ci
npm run dev
```

## Publicação

### Netlify

Use o comando `npm run build` e o diretório `dist`. Configure `CIFRARIO_API_URL` no escopo de runtime da aplicação com a URL `workers.dev` do Worker. A senha não é uma variável da Netlify.

### Cloudflare D1 e Worker

Crie um banco D1 e aplique a migração SQL de `drizzle/0000_careful_skaar.sql`. Configure no Worker:

- `DB`: binding do banco D1.
- `CIFRARIO_FRONTEND_URL`: origem pública exata da interface.
- `CIFRARIO_LOGIN_PASSWORD`: segredo do login interno.
- `CIFRARIO_SESSION_SECRET`: segredo aleatório forte usado para assinar sessões.

Para compilar localmente, defina `CLOUDFLARE_ACCOUNT_ID` e `CIFRARIO_D1_DATABASE_ID`, depois execute `npm run build:worker`. Os segredos devem ser cadastrados na Cloudflare como Worker Secrets, nunca em `wrangler.json`, `.env` versionado, logs ou arquivos do Git.

## Qualidade e segurança

- Sessões `HttpOnly`, `Secure`, `SameSite=Lax` e validade de oito horas.
- Respostas financeiras sem cache compartilhado.
- As rotas de escrita exigem sessão e validam a origem.
- Arquivos visuais em WebP para reduzir o peso do primeiro carregamento.
- O fluxo de aprovação é uma demonstração com perfis fictícios, não uma identidade de produção.
