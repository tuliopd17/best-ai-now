# Melhor IA Agora

Site estático que mostra, de forma dinâmica, **qual modelo de IA tem o melhor
custo-benefício no momento**, combinando força (Artificial Analysis Intelligence
Index) e custo (US$ por milhão de tokens).

Dados: [Artificial Analysis](https://artificialanalysis.ai) — atribuição obrigatória.

## Como usar

```bash
# Consultar o ranking atual em privado (configure AA_API_KEY no ambiente)
node scripts/update-data.mjs --rank-only

# Testar a integração sem usar uma chave real
node --test scripts/update-data.test.mjs
```

Abra `index.html` ou rode `npm run dev` para ver o último snapshot do site.
O preset do CLI é o mesmo Equilibrado da interface.

## A fórmula

```
Score(m) = 100 × [ (I_m / 100)^γ ÷ P_m^β ] ÷ máximo entre os modelos
```

- `I_m` — Intelligence Index do modelo (0–100, medido independentemente pelo AA)
- `P_m` — preço combinado em US$/1M tokens (3 partes entrada : 1 parte saída, padrão AA)
- `γ` (padrão 4) — recompensa convexa por inteligência: pontos no topo do índice são
  exponencialmente mais difíceis de obter, então valem mais
- `β` (padrão 0,35) — comprime a escala de preços (que varia mais de 100× entre
  modelos) para que um modelo minúsculo e barato não domine só por ser barato
- O líder do momento vale 100; os demais são relativos a ele

Presets no site: **Equilibrado** (γ=4, β=0,35), **Economia** (γ=3, β=0,5),
**Desempenho** (γ=5, β=0,25) — além de sliders para personalizar. Por padrão o
ranking exclui modelos descontinuados, com índice apenas estimado, ou abaixo da
inteligência mínima escolhida (padrão 40).

## Fonte e atualização

O script usa a [API oficial do Artificial Analysis](https://artificialanalysis.ai/data-api)
e lê todas as páginas. O modo padrão salva os dados de uso interno em
`.aa-private/` (ignorado pelo Git). `--rank-only` não grava arquivos.
A cobertura e os campos disponíveis variam por plano; o CLI não pode aplicar
flags de descontinuação ou estimativa quando a fonte não as fornece.

O GitHub Pages continua exibindo o último snapshot publicado. A atualização
pública é opt-in: ative a variável de repositório `AA_PUBLICATION_AUTHORIZED=true`
e configure o secret `AA_API_KEY` com uma chave comercial somente após confirmar
que a licença permite a redistribuição neste site. A chave gratuita não permite
redistribuição. No GitHub Actions o fluxo autorizado roda às 06:00 de Brasília
ou manualmente. Se a busca falhar, o snapshot anterior fica intacto.
