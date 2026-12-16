# KasKo — retornáveis e comodatos

**Saiba quanto do seu dinheiro está parado na rua, em caixas e cascos, e com qual cliente.**

KasKo é um web app para distribuidoras e comércios que deixam itens retornáveis ou em comodato com o cliente: caixas plásticas, vasilhames, paletes e freezers.

## O problema

O item sai na entrega e fica com o cliente. O controle costuma ser caderno, planilha ou a memória do entregador. Quando some, a empresa repõe — sem saber quanto perde por mês, nem com quem está. Uma caixa de R$ 35 que some por semana são mais de R$ 1.800 por ano.

## Funcionalidades (versão de teste)

- **Movimentar:** Deixei e Recolhi por item na mesma tela, com prévia "Saldo: 14 → 16", quem recebeu e foto opcional. Funciona offline depois da primeira carga.
- **Clientes:** saldo por cliente em unidades e em reais, busca, ordem por maior saldo ou mais antigo.
- **Parados:** itens há 7–14, 15–29 e 30+ dias, por ordem de saída (FIFO — recolhimento abate primeiro as unidades mais antigas).
- **Comprovante e cobrança** prontos para abrir no WhatsApp ou copiar.
- **Correção com estorno:** lançamento nunca é editado nem apagado; o original fica visível, riscado.
- **Perdido/quebrado:** baixa com motivo, somando em Perdas pelo valor do dia.
- **Backup:** exportar/restaurar JSON, juntando registros por ID.
- **Demonstração:** dados fictícios separados dos dados reais, para mostrar o app vendendo.
- Saldo sempre calculado da soma dos movimentos — nunca existe saldo editável.

## Status e limitações honestas

Versão de teste, piloto por convite. **Os dados ficam só no aparelho** (IndexedDB): faça backup toda semana. Nuvem, equipe e login por entregador estão planejados, sem data prometida. Não emite nota fiscal, não controla estoque, não substitui ERP.

## Planos

Piloto por convite — condições conversadas direto com cada empresa. A página pública não anuncia preço.

## Como rodar

É HTML/CSS/JS puro, sem build:

```bash
cd kasko
python3 -m http.server 8000
# abra http://localhost:8000
```

Landing page em `landing/`. Testes da lógica:

```bash
node tests/logica.test.js
```

## Estrutura

```
index.html            app
css/app.css           estilo (escuro/vermelho, mobile-first)
js/logica.js          saldo, FIFO de parados, perdas (testável em Node)
js/app.js             telas, IndexedDB, backup, demonstração
sw.js                 offline depois da primeira carga
manifest.webmanifest  instalar na tela inicial
landing/index.html    página comercial (piloto por convite, sem preço)
apresentacao.md       pitch, roteiro de demo e objeções
tests/logica.test.js  teste de aceite da lógica
```

## Roadmap

1. Validar o piloto com distribuidoras de água, bebidas/gelo e hortifruti.
2. Nuvem e equipe: vários aparelhos, gestor e entregador.
3. Relatórios por período e número de série para freezer/comodato.
4. Domínio próprio para o site.

## Quem faz

Vitor, de Várzea Grande/Cuiabá (MT) — experiência com estoque, conferência e depósito no varejo.
