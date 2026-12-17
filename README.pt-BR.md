# Visual Disk Analyzer

**Windows Disk Analyzer — veja o que está ocupando o seu disco.**

Um app web local para Windows, sem dependências, que escaneia o seu disco e mostra para onde o espaço foi: um treemap interativo dos maiores arquivos, as maiores pastas, a divisão por tipo de arquivo e um painel de limpeza segura para mover arquivos para a Lixeira ou excluir permanentemente.

![Platform](https://img.shields.io/badge/platform-Windows-0078D4?logo=windows&logoColor=white)
![Node.js](https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white)
![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

![Demonstração do Visual Disk Analyzer](docs/demo.gif)

> [English](README.md) · Português

## Recursos

- 🗺️ **Treemap interativo** — os maiores arquivos aparecem como blocos coloridos (vídeo, imagem de disco, compactado, programas, fotos, áudio, documentos, banco de dados, VMs), com tamanho proporcional ao espaço ocupado.
- 📁 **Maiores pastas** — veja quais pastas e subpastas mais consomem espaço.
- 🧩 **Por tipo de arquivo** — tamanho total e quantidade por extensão.
- 🔎 **Tabela dos maiores arquivos** — busque por nome ou caminho, filtre por tamanho (> 10 MB, > 100 MB, > 1 GB), selecione vários arquivos e abra a pasta no Explorador.
- 🗑️ **Limpeza segura** — mova os arquivos selecionados para a Lixeira (reversível) ou exclua permanentemente (com confirmação dupla). A exclusão é restrita a arquivos dentro da pasta do seu usuário.
- ⚡ **Progresso ao vivo** — o scan mostra resultados parciais enquanto roda e pode ser reiniciado a qualquer momento.
- 🌐 **Interface bilíngue** — English e Português, com troca em um clique (detecta o idioma do navegador).
- 🔒 **Local e offline** — sem dependências, sem telemetria, sem requisições externas. Tudo roda na sua máquina com Node.js puro e JavaScript puro.

## Requisitos

- Windows 10 ou 11
- [Node.js](https://nodejs.org/) 18 ou mais novo (não precisa de `npm install` — zero dependências)

## Como usar

1. Clone ou baixe este repositório.
2. Dê dois cliques em **`start.bat`** — ou rode:

   ```powershell
   node server.js
   ```

3. O navegador abre em **http://localhost:8000**.

Por padrão ele escaneia a sua pasta de usuário (`C:\Users\<você>`). Para escanear o disco inteiro a partir de um PowerShell elevado, rode:

```powershell
.\start-elevated.ps1
```

Isso inicia o servidor com `DISK_SCAN_ROOT=C:\`.

### Configuração

| Variável de ambiente | Padrão | Descrição |
|---|---|---|
| `DISK_ANALYZER_PORT` | `8000` | Porta HTTP da interface web |
| `DISK_SCAN_ROOT` | Pasta do usuário | Pasta escaneada ao iniciar |

### Acesso pela rede local (opcional)

O servidor escuta em `0.0.0.0`, então dá para abrir de outro dispositivo da rede. Para liberar no Firewall do Windows (TCP 8000, somente sub-rede local), rode **`add-firewall.ps1`** como administrador e acesse `http://<ip-do-pc>:8000`.

> ⚠️ O app não tem autenticação. Só habilite o acesso pela rede em redes confiáveis.

## Como funciona

- `server.js` é um servidor HTTP em Node.js. Ao iniciar, ele percorre a pasta escolhida (ignorando links simbólicos), coleta o tamanho dos arquivos em lotes e agrega os totais por pasta de primeiro nível, segundo nível e extensão.
- `public/index.html` é uma interface de página única em JavaScript puro que consulta `/api/status` durante o scan, carrega `/api/data` ao terminar e desenha o treemap, as barras e a tabela.
- Nada é enviado para lugar nenhum; todos os dados ficam em memória na sua máquina.

### API

| Método | Endpoint | Descrição |
|---|---|---|
| `GET` | `/api/health` | Verificação de saúde |
| `GET` | `/api/status` | Progresso do scan, discos e pasta do usuário |
| `GET` | `/api/data` | Maiores arquivos, treemap, pastas e extensões |
| `POST` | `/api/scan` | Inicia um scan (`{ "root": "C:\\alguma\\pasta" }`) |
| `POST` | `/api/delete` | Move para a Lixeira ou exclui permanentemente (`{ "paths": [...], "permanent": false }`) |
| `POST` | `/api/open` | Abre o Explorador com o arquivo selecionado (`{ "path": "..." }`) |

## Notas de segurança

- A exclusão é limitada a arquivos **dentro da pasta do seu usuário**; qualquer outro caminho é rejeitado pelo servidor.
- “Mover para Lixeira” usa a Lixeira do Windows (reversível, mas o espaço só é liberado depois de esvaziá-la).
- “Excluir permanente” pede confirmação duas vezes e não tem volta.
- Links simbólicos são ignorados durante o scan.

## Estrutura do projeto

```text
disk-analyzer/
├── server.js            # Servidor Node.js: scanner + API REST
├── public/
│   └── index.html       # Interface única (treemap, gráficos, tabela, i18n)
├── start.bat            # Atalho para abrir com dois cliques
├── start-elevated.ps1   # Escaneia C:\ a partir de um PowerShell elevado
├── add-firewall.ps1     # Regra de firewall opcional para acesso na rede local
├── docs/
│   └── demo.gif         # Animação de demonstração usada neste README
├── package.json
└── LICENSE
```

## Licença

[MIT](LICENSE)
