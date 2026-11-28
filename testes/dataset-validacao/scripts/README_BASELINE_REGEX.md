# Reprodução do baseline somente com regex

O baseline usa o backend 1.2.2 do commit `fff9466`, sem Groq/LLM, banco, MinIO, Docker ou chamadas de rede. Ele reutiliza os módulos TypeScript originais de extração, evidência, normalização e regras.

## Preparar o worktree

Em um terminal Git, dentro de `validation_docments`:

```powershell
git worktree add --detach C:\temp\validoc-fff9466 fff9466
cd C:\temp\validoc-fff9466\backend
npm ci
```

O `npm ci` instala as dependências do backend na versão do commit. Não é necessário configurar chave da Groq.

## Executar

Ajuste os caminhos e execute o script que está no workspace principal:

```powershell
$env:VALIDOC_BASELINE_WORKTREE='C:\temp\validoc-fff9466'
$env:VALIDOC_BASELINE_DATASET='C:\temp\validoc-fff9466\testes\dataset-validacao'
$env:VALIDOC_BASELINE_BACKEND='C:\temp\validoc-fff9466\backend'
$env:VALIDOC_BASELINE_OUT='C:\temp\validoc-fff9466\testes\dataset-validacao\resultados\baseline_regex_fff9466'
node -r 'C:\temp\validoc-fff9466\backend\node_modules\ts-node\register\transpile-only' 'C:\Users\gabriel.guedes\Music\ggr\tcc\validation_docments\testes\dataset-validacao\scripts\baseline_regex.cjs'
```

O script verifica o commit, bloqueia e conta tentativas de rede, processa os 50 PDFs métricos e grava o JSON no formato aceito por `calcular_metricas.py`.

## Calcular as métricas

```powershell
python 'C:\temp\validoc-fff9466\testes\dataset-validacao\scripts\calcular_metricas.py' 'C:\temp\validoc-fff9466\testes\dataset-validacao\resultados\baseline_regex_fff9466\execucao_upload_regex_fff9466.json'
```

## Resultado desta rodada

- 50 documentos, 750 pares documento-regra e 850 campos;
- VP 42, FP 708, FN 0, VN 0;
- precisão 0,056, revocação 1,000, F1 0,106 e acurácia 0,056;
- 0/832 campos preenchidos extraídos; 18/850 acertos são campos vazios;
- todas as 750 regras em `nao_encontrado` e os 50 documentos inconclusivos.

A revocação 1,000 resulta de marcar tudo como pendente, não de detectar os erros com precisão. Os quatro arquivos de robustez ficam fora deste baseline.
