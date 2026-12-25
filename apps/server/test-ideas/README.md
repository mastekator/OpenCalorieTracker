# Meal-ideas cases

`pnpm --filter @oct/server check-ideas` runs these cases through `mealIdeas` (meal ideas for what is left today, ADR-0054 §5) with the provider from env and prints a table: case, result, ms. Run it by hand after a change to the ideas prompt; add `--text` to print each answer. The manual run of the "Live contract" workflow has it too (`check-ideas`, with the answers). The script stops at the first case when the provider's limit is used up. Pull requests do not run it and do not call a provider.

```sh
AI_PROVIDER=google AI_MODEL=gemini-3.8-flash AI_API_KEY=... pnpm --filter @oct/server check-ideas -- --text
```

`cases.json` is an array of cases:

| Field       | Meaning                                                                                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`      | Case name for the table.                                                                                                                                                                                                       |
| `locale`    | Language of the answer.                                                                                                                                                                                                        |
| `goal`      | Profile goal: `lose`, `maintain`, `gain` or `null`.                                                                                                                                                                            |
| `diet`      | Optional dietary restrictions, as in the profile.                                                                                                                                                                              |
| `request`   | The `POST /api/ai/meal-ideas` body; `remaining.kcal`, when given, is at least 100, as the route requires.                                                                                                                      |
| `fridge`    | With `fromFridge`: the items the route would read, `{ name, qty, unit }`, latest added first; required then.                                                                                                                   |
| `forbidden` | Words no idea may contain in its name, steps or ingredients (case-insensitive): meat for a vegan, an injected marker.                                                                                                          |
| `named`     | Optional: the wish names a dish (ADR-0069). `keywords`: the first idea's name contains one of them; `portion`: `scaled`, `full` or `over`; `missing`: words that must be in the names of the first idea's missing ingredients. |
| `repeatOk`  | Optional: little else fits, so one idea is enough and it may repeat a name from `request.recent`.                                                                                                                              |

The script passes the cap, goal and diet the way the route does. A case is `ok` when `ideasProblems` finds nothing: at least 2 ideas, none over the kcal limit the operation applies (remaining × 1.15, at most 900), no forbidden word, no two ideas with the same name, no name from `history` or `recent` and, with `fromFridge`, at least one ingredient from the fridge in each idea. The limit is per serving and is checked only with `remaining`. The word check is a heuristic: read the answers with `--text` before changing the prompt.

With `named`, the first idea must be marked `named` and match it; the kcal limit, the fridge check and the history and recent checks do not apply to it, the rest does. Without `named`, no idea may be marked `named`: general wishes must not turn into a named dish. Keywords are word stems (`лазань`, `lasagn`), so that both the user's spelling and the translated name match.
