# Baseline somente com regex — ValiDoc 1.2.2

Execução local em 28/11/2026, com o commit `fff9466`, sem Groq/LLM, APIs externas, banco, MinIO ou Docker. Foram processados os 50 PDFs sintéticos de métrica; os quatro arquivos de robustez ficaram fora do escopo.

## Resultados

| Recorte | VP | FP | FN | VN | Precisão | Revocação | F1 | Acurácia |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Geral (750) | 42 | 708 | 0 | 0 | 0,056 | 1,000 | 0,106 | 0,056 |
| Plano (375) | 23 | 352 | 0 | 0 | 0,061 | 1,000 | 0,116 | 0,061 |
| Diário (375) | 19 | 356 | 0 | 0 | 0,051 | 1,000 | 0,096 | 0,051 |

- Extração: 0 corretos, 18 ausências corretas, 832 não extraídos, 0 divergentes e 0 inventados; acurácia 18/850 = 2,1%.
- Todos os 750 pares documento-regra terminaram em `nao_encontrado`.
- Todos os 50 documentos ficaram inconclusivos e aguardaram revisão.
- Os 36 documentos com erro foram retidos apenas pela inconclusividade generalizada.
- Detecção exata das ocorrências cobertas por regra: 15/39 = 38,5%; as demais foram parciais.

A revocação 1,000 não significa boa detecção: o baseline não aprovou nenhuma regra e produziu 708 falsos positivos. A camada regex genérica do commit procura aliases no início de linhas e não correspondeu aos rótulos do layout sintético.

## Comparação com o pipeline híbrido

| Configuração | Precisão | Revocação | F1 | Acurácia | Revisão documental | Extração |
|---|---:|---:|---:|---:|---:|---:|
| Regex isolada | 0,056 | 1,000 | 0,106 | 0,056 | 50/50 | 2,1% |
| Híbrido regex + LLM, rodada de 22/10/2026 | 0,103 | 1,000 | 0,187 | 0,512 | 42/50 | 48,5% |

O híbrido reduziu a fila e melhorou a precisão, mas a API de linguagem não respondeu em 23/50 documentos. O resultado não isola causalmente o LLM nem mede desempenho em PDFs reais.

## Arquivos

- `execucao_upload_regex_fff9466.json`: saída bruta no formato de `calcular_metricas.py`.
- `metricas_resumo.json`: consolidação numérica.
- `equivalencia_oraculo.json`: validação do motor TypeScript contra o oráculo Python.
- `regras_upload_regex_fff9466.csv`: 750 linhas documento-regra.
- `extracao_upload_regex_fff9466.csv`: 850 linhas documento-campo.
- `erros_upload_regex_fff9466.csv`: 42 ocorrências de erro.

O script portátil está em `../../scripts/baseline_regex.cjs`; as instruções estão em `../../scripts/README_BASELINE_REGEX.md`.
