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

## Android no Code on the Go

Abra a raiz SicoobPRO, onde está settings.gradle. Sincronize o Gradle e execute o módulo app. A primeira compilação precisa de acesso à internet para baixar as dependências. Use JDK 17, Gradle 9.6.1 e SDK 35. Depois de instalado, o aplicativo funciona sem acesso à internet. Use uma versão atual do Android System WebView.

O APK tem contas locais independentes do site. No primeiro uso, toque em Criar conta. As atividades e os traços ficam no IndexedDB privado do aplicativo, cifrados por perfil. Não há sincronização, recuperação de senha ou cópia remota. Aguarde Salvo antes de fechar. Limpar dados, desinstalar ou perder a senha pode causar perda dos registros. Atualize com a mesma chave de assinatura.

Para desenvolver, altere a interface compartilhada em android/Organizer.tsx, app/paper.tsx e app/globals.css. Depois de npm ci, execute node android/bundle.mjs e inclua os arquivos gerados em app/src/main/assets no commit. A compilação Android usa esses arquivos prontos e dispensa Node no tablet.

## Android 1.1

Esta atualização mantém o identificador do aplicativo, o endereço interno do WebView e o IndexedDB OrganizadorPA versão 1. Instale sobre a versão atual com a mesma assinatura. Os cadernos antigos aparecem como atividades concluídas. As observações de atividades existentes são gravadas a cada traço. Para uma atividade nova, preencha o título e toque em Salvar. A versão web anterior permanece separada.

Em Configurações, exporte um arquivo cifrado de até 32 MB. Mantenha uma cópia fora do aparelho. A restauração exige o mesmo e-mail e senha, adiciona registros ausentes e mantém os existentes.

Configurações → Backup e restauração → Dados locais reúne todas as atividades da conta. O APK não pede permissão de internet. Para transferir dados, exporte o arquivo e importe no outro aparelho. A importação preserva as atividades já presentes com o mesmo identificador.

Teste com Node 24 e fake-indexeddb instalado em desenvolvimento usando node tests/mobile.mjs.
