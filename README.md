# Juice Bounty Lab

CRUD em Node.js/Express para um laboratorio ficticio de juices, criado para estudo controlado de bug bounty e seguranca ofensiva em ambiente local.

> Aviso: este projeto e intencionalmente vulneravel. Rode apenas em maquina local, VM ou rede isolada. Nao publique este laboratorio na internet.

## O que o projeto tem

- Autenticacao com cadastro, login, logout e recuperacao de senha simulada.
- CRUD de amostras de laboratorio com nome, lote, acidez, brix, notas, comentarios e status.
- Pagina de perfil com bio, visibilidade, e-mail de recuperacao e upload de avatar.
- Diretorio de usuarios.
- Preview de URL para integracoes externas.
- Carteira de creditos e resgate de cupons.
- Frontend estatico servido pelo proprio backend.
- Persistencia local em JSON.

## Classes de vulnerabilidades intencionais

O laboratorio contem falhas propositais em fluxos realistas, com nivel medio a alto de dificuldade.

Este README nao inclui payloads, passos de exploracao ou walkthroughs.

## Requisitos

- Node.js 20 ou superior.
- npm.

Projeto validado localmente com:

- Node.js `v24.12.0`
- npm `11.13.0`

## Como rodar

```bash
npm install
npm start
```

A aplicacao roda em:

```text
http://localhost:6111
```

Para desenvolvimento com restart automatico:

```bash
npm run dev
```

## Contas seed

| E-mail | Senha | Papel |
| --- | --- | --- |
| `lina@juice.local` | `Lina!2345` | Analista |
| `niko@juice.local` | `Niko!2345` | Analista |
| `admin@juice.local` | `Admin!2345` | QA Manager |

Tambem e possivel criar usuarios pela tela de cadastro.

## Persistencia local

Na primeira execucao, o servidor cria:

- `data/db.json`: usuarios, amostras, cupons e auditoria.
- `data/outbox.json`: simulacao local de entrega de e-mails.
- `uploads/`: imagens enviadas pelo perfil.

Para resetar o laboratorio, pare o servidor e apague os arquivos JSON dentro de `data/`. Eles serao recriados na proxima execucao.

## Estrutura

```text
.
├── public/
│   ├── app.js
│   ├── index.html
│   ├── juice-lab-mark.svg
│   └── styles.css
├── src/
│   └── server.js
├── uploads/
├── package.json
└── README.md
```

## Observacoes de seguranca

Este app replica padrões comuns de aplicacões reais, mas não deve ser usado como base de producão. As proteções estão incompletas por design, e algumas decisões de implementação existem apenas para fins de laboratorio.
