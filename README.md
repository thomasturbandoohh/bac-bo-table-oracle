# Bac Bo Table Oracle

Criar uma plataforma simples (nome: BILLION) que é o meu servidor de sinais de Bac Bo Live pro Telegram. Use Lovable Cloud como backend.

**Entrada**
- Quando você entra, a página pede uma key. Só eu vou usar. A primeira key que eu colocar na plataforma vira a key de acesso; depois disso, só essa key libera o painel.

**Painel (uma tela só, muito simples)**
- Um card pra preencher tudo: token do bot do Telegram, chat ID do canal, a key da API da LynxMetrics e o link da página de apostas (pro botão "Apostar aqui").
- Botão "Ligar". Quando eu preencher tudo e clicar em "Ligar", aparece outro card com o robô dizendo que foi ligado com sucesso e que já está mandando os sinais, com o botão "Desligar", que para de mandar.
- Se eu fechar o site ou sair, o robô continua rodando no servidor e mandando sinais mesmo comigo offline.
- A plataforma não mostra as estratégias nem nada do que vem da API. Isso fica só no servidor/código.
- Cards bem organizados e bem centralizados, sem bugs. Design dark, preto escuro.

**Fonte dos resultados**
- LynxMetrics, mesa Bac Bo Live (Evolution): https://lynxmetrics.com/en/docs — base `https://api.lynxmetrics.com/v1/bacbo-live`, key no header `x-api-key` (começa com `sk-lynx`). Tem `/latest`, histórico e stream SSE.
- Azul = Player, Vermelho = Banker, Empate = Tie.

**Robô (tudo automático, sem regra editável no painel)**
- O bot tem que saber raciocinar, analisar padrões e usar matemática de probabilidades sozinho pra decidir a entrada (azul ou vermelho), sempre com proteção no empate.
- Só um gale.
- Empate (na primeira ou no gale) conta como green, porque a proteção pagou.
- Depois de um green, espera uma rodada pra analisar o padrão antes do próximo sinal. Depois de red, volta a analisar.
- Só um sinal aberto por vez.

**Mensagens no Telegram (sem o nome da plataforma nas mensagens)**

1. Entrada — vai como card (imagem com a mensagem embaixo; a imagem pode ter um efeito de vidro líquido) e um botão inline "🎰 APOSTAR AQUI" que leva pro link de apostas configurado:
```
ENTRADA CONFIRMADA 🚨

🎲 Mesa: Bac Bo Live
🔵 Entrar no: AZUL
🟡 Proteção: EMPATE
🔁 Até 1 gale
🎯 Último resultado: 🔴
```

2. Gale (sem taxa), com o botão "🎰 APOSTAR AQUI":
```
GALE 1 ⚠️

Saiu 🔴, seguimos para o gale.
🔵 Dobrar no: AZUL
🟡 Manter proteção no EMPATE
```

3. Green (título só "GREEN"; a linha de baixo muda: "🎯 Acertamos de primeira", "🔁 Batemos no gale" ou "🛡️ A proteção no empate pagou"):
```
GREEN ✅✅✅

🎯 Acertamos de primeira
🎲 Resultado: 🔵 9 x 5 🔴
📈 Assertividade: 85,7%
```

4. Red:
```
RED ❌❌❌

🎲 Resultado: 🔴 10 x 4 🔵
📉 Assertividade: 81,8%
🧠 Voltando a analisar a mesa…
```

5. Placar — sai depois de cada green e de cada red:
```
PLACAR 📊

✅ Green: 18
❌ Red: 3
🎯 Assertividade: 85,7%
```

6. Sequência — a partir de 3 greens seguidos (3, 4, 5, 6...):
```
SEQUÊNCIA 🔥🔥🔥

Estamos com 5 greens seguidos!
Fica ligado no próximo sinal.
```
(os números são exemplos; as cores/entrada mudam conforme o sinal)

Guarde o token do bot e a key da API com segurança no servidor. Construa um app real funcionando, não um protótipo clicável.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://bac-bo-table-oracle.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/7260d246-4d74-4327-b27a-4fa38ee22a28).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
