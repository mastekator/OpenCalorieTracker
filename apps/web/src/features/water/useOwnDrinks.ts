import { drinkNameTaken, type Drink, type DrinkInput } from '@oct/shared';
import { saveDrink, useCustomDrinks, useDb } from '../../data/DataContext';
import { useUndoDelete } from '../diary/undoDelete';

/** The user's own drinks without those just deleted («Undo» is still offered), and saving one. */
export function useOwnDrinks() {
  const db = useDb();
  const { hidden, settle } = useUndoDelete();
  const all = useCustomDrinks();
  const own = all?.filter((d) => !hidden.has(`custom:${d.id}`));
  const save = async (input: DrinkInput, drink?: Drink) => {
    // The server holds a deleted drink's name until its delete is through.
    for (const d of all ?? [])
      if (
        hidden.has(`custom:${d.id}`) &&
        drinkNameTaken(input.name, [d], drink)
      )
        await settle(`custom:${d.id}`);
    return saveDrink(db, input, drink?.id);
  };
  return { own, save };
}
