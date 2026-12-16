# C.A.R.M.A.

**Criador de Aventuras, Raças, Magias e Aventureiros.**

O frontend estático é publicado pelo GitHub Pages e usa Supabase Auth e PostgreSQL.

## Configurar o GitHub Pages

Publique o branch `main` usando a pasta raiz do repositório. Sem uma sessão ativa, a raiz encaminha para `/login/`.

## Ativar login com Discord

1. Crie uma aplicação no [Discord Developer Portal](https://discord.com/developers).
2. Em OAuth2, cadastre este redirect URI:

   `https://xvemeofxxawajxyvdftw.supabase.co/auth/v1/callback`

3. No Supabase, abra **Authentication → Sign In / Providers → Discord**, habilite Discord e informe o Client ID e o Client Secret da aplicação.
4. Em **Authentication → URL Configuration**, defina a URL do site como `https://fake-zzz.github.io/CARMA/` e adicione essa mesma URL à lista de redirect URLs permitidas.

Mantenha o Client Secret somente nas configurações do Supabase; ele não deve entrar neste repositório. A chave publishable usada pelo frontend é feita para uso no navegador e as tabelas usam RLS.

## Perfil e exclusão

O perfil fica em `public.profiles`, ligado à conta do Supabase Auth. A tabela permite que cada pessoa leia e atualize somente o próprio perfil; o cargo padrão é `Jogador`. A função `delete-own-account` só exclui a conta correspondente ao token autenticado.
