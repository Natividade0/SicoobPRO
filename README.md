# Sicoob PRO

Organizador web independente para tablet. O acesso à hospedagem é privado. Dentro dele, crie uma conta do organizador com e-mail e senha exclusiva de pelo menos 10 caracteres. O cadastro não verifica a caixa postal. Não use credenciais bancárias.

Cada perfil está vinculado à identidade da hospedagem. Apenas o titular da hospedagem pode acessar a publicação privada. A sessão do perfil dura até 24 horas e termina ao sair. No tablet compartilhado, use Sair e encerre também o acesso à hospedagem. Não há recuperação de senha.

Abra um PA e toque em Adicionar atividade. Toque no status para concluir ou reabrir. Em Anotações, use caneta ou dedo. A borracha apaga parte dos traços. A limpeza pode ser desfeita. O histórico fica no banco. Evite editar a mesma folha simultaneamente em dois aparelhos. Aguarde Salvo antes de fechar a aba. Sem conexão, a página tenta reenviar os traços enquanto está aberta. Dados pendentes podem se perder ao fechar a aba.

Aplicação independente sem integração com serviços bancários. Antes de registrar dados institucionais, valide acesso, política de retenção, hospedagem e uso com a área responsável.

## Desenvolvimento local

Use Node.js 24 e npm. Depois de instalar as dependências, gere a configuração e aplique cada migração nova uma única vez. O ambiente de desenvolvimento usa uma identidade de teste. Não o exponha à rede.

```bash
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000*.sql
node tests/accounts.mjs
npm run dev
```

O ambiente hospedado fornece a identidade externa e o banco D1. Em produção, mantenha o controle de acesso da hospedagem. Dados do ambiente local não são transferidos para o site.
