# Estimativa offline de custo e escalabilidade da API Groq

Análise em 28/11/2026, baseada no backend 1.2.2 (`fff9466`) e nos 50 PDFs sintéticos. Não houve chamada paga, inferência, leitura de chave ou faturamento real.

## Consumo estimado

- Prompt `system`: 209 tokens.
- Entrada média por documento, incluindo envelope Harmony compatível: **3.109,8 tokens**.
- Nenhum prompt foi truncado pelo limite de 12.000 caracteres.
- O backend não envia `max_completion_tokens`; por isso, 300 e 600 tokens de saída são cenários, não limites efetivos.

## Custos estimados em USD

Preços oficiais consultados em 28/11/2026: 20B a US$ 0,075/1M de entrada e US$ 0,30/1M de saída; 120B a US$ 0,15/1M e US$ 0,60/1M.

| Modelo | Saída | Chamadas/documento | Custo/documento | 1.000 documentos | 10.000 documentos |
|---|---:|---:|---:|---:|---:|
| 20B | 300 | 1,0 | 0,000323 | 0,323235 | 3,232350 |
| 20B | 300 | 1,5 | 0,000485 | 0,484853 | 4,848525 |
| 20B | 600 | 1,0 | 0,000413 | 0,413235 | 4,132350 |
| 20B | 600 | 1,5 | 0,000620 | 0,619853 | 6,198525 |
| 120B | 300 | 1,0 | 0,000646 | 0,646470 | 6,464700 |
| 120B | 300 | 1,5 | 0,000970 | 0,969705 | 9,697050 |
| 120B | 600 | 1,0 | 0,000826 | 0,826470 | 8,264700 |
| 120B | 600 | 1,5 | 0,001240 | 1,239705 | 12,397050 |

Para 10.000 documentos, a faixa modelada é **US$ 3,232350 a US$ 12,397050**. O 120B custa o dobro do 20B nos preços consultados.

## Escala

- Plano Free: 30 RPM, 8.000 TPM, 1.000 RPD e 200.000 TPD. Para 1.000 documentos, são necessárias 18–28 janelas diárias; para 10.000, 171–279.
- Developer base: 1.000 RPM e 250.000 TPM. Para 10.000 documentos, o limite inferior teórico é 2,27–3,71 horas, sem fila, latência, backoff ou outras chamadas.
- A cota é compartilhada pela organização com explicações de regras, pareceres e demais operações.

## Ressalvas

1. Não é medição financeira real; não foram lidos `usage.prompt_tokens` nem `completion_tokens`.
2. Tokens de raciocínio podem elevar a saída além de 600 tokens.
3. O código permite duas tentativas externas e até quatro modelos por tentativa, com até oito requests HTTP por documento no pior caso.
4. Cache e Batch API podem reduzir custos, mas não foram considerados como economia garantida.
5. Impostos, câmbio, infraestrutura, storage, banco e OCR ficam fora da estimativa.

## Fontes oficiais

- https://console.groq.com/docs/model/openai/gpt-oss-20b
- https://console.groq.com/docs/model/openai/gpt-oss-120b
- https://console.groq.com/docs/rate-limits
- https://console.groq.com/docs/models
- https://console.groq.com/docs/reasoning
- https://console.groq.com/docs/prompt-caching
- https://console.groq.com/docs/batch

O JSON `custo-groq.json` contém os prompts reconstruídos, hashes, contagens e cenários individuais.
