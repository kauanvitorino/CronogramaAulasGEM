# Cronograma GEM

Cronograma das aulas do MSA (Grupo de Estudos Musicais): distribui as
aulas no calendário pulando férias e feriados, com ensaios de dia fixo
(rodízio por ordem no mês — 1ª a 5ª, "Último" ou toda semana), grade de
assuntos editável (63 aulas nos 4 períodos) e cronogramas salvos.

- Calendário mensal imprimível em PDF (A4 paisagem, um mês por página)
- Lista em PDF e CSV, e arquivo .ics discreto para a agenda
- Feriados automáticos por cidade/UF (nacionais, estaduais e municipais
  quando a base cobre a cidade), com feriados manuais e removíveis

## Usar

Site publicado pelo GitHub Pages a partir da pasta `docs/`:
https://kauanvitorino.github.io/CronogramaAulasGEM/

Os cronogramas salvos e a grade editada ficam **no aparelho de quem usa**
(localStorage do navegador): não sobem para servidor nenhum e não
sincronizam entre celular e computador. Limpar os dados do navegador
apaga os salvos — exporte o PDF/CSV do que quiser guardar.

## Atualizar

```sh
bun install
bun run build   # gera docs/index.html, docs/app.js e docs/app.css
```

Commit e push na `main` publicam sozinhos (Pages: branch `main`, pasta
`/docs`).

## Fontes dos feriados

- Nacionais: [BrasilAPI](https://brasilapi.com.br/api/feriados/v1/2026)
- Estaduais/municipais: base aberta
  [feriados-municipais-br](https://github.com/phsa7/feriados-municipais-br)
  (cada feriado cita a lei); código IBGE da cidade pela BrasilAPI.
