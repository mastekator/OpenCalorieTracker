/* New copy of OCT-1563: key, RU, EN, note. Plain spaces here; numbers and units are glued in code. */
const COPY = [
  ['ready.row.title', 'Из готового · {when}', 'From cooked · {when}', ['Строка переключателя. {when} как везде: «сегодня», «вчера», «30 дек.»', 'The switch row. {when} as elsewhere: today, yesterday, Dec 30']],
  ['ready.row.a11y', 'Из готового, {when}: {name}', 'From cooked, {when}: {name}', ['Имя переключателя для диктора. Состояние читает role="switch"', 'Switch name for a screen reader. role="switch" says on or off']],
  ['ready.row.on', 'Вычитаем {g}. Остаётся {left}.', 'Uses {g}. Left: {left}.', ['Включено. {g} = grams + givenG', 'On. {g} = grams + givenG']],
  ['ready.row.on_given', 'Вычитаем {g} вместе с отданным. Остаётся {left}.', 'Uses {g}, including what you gave away. Left: {left}.', ['Включено, часть отдана', 'On, part was given away']],
  ['ready.row.on_last', 'Вычитаем {g}. Ничего не остаётся.', 'Uses {g}. Nothing left.', ['Порция равна остатку. И сохранённая запись, после которой блюдо закончилось', 'The portion equals what is left. Also a saved entry that finished the dish']],
  ['ready.row.on_last_given', 'Вычитаем {g} вместе с отданным. Ничего не остаётся.', 'Uses {g}, including what you gave away. Nothing left.', ['То же, часть отдана', 'The same, part was given away']],
  ['ready.row.over', 'Больше, чем осталось ({left}). Блюдо закончится.', 'More than is left ({left}). The dish will be finished.', ['До сохранения. Начало как в листе порции; «Запишем {g}» убрано: при делении это была бы неправда', 'Before saving. Starts as in the portion sheet; “We’ll log {g}” is dropped, it would be false after a split']],
  ['ready.row.off', 'Не вычитаем. В готовом {left}.', 'Not used. Left: {left}.', ['Выключено. {left} без этой порции', 'Off. {left} without this portion']],
  ['fridge.history.whose', 'Холодильник: {name}', 'Fridge: {name}', ['Уже есть. Только для чужого холодильника', 'Already shipped. Only for someone else’s fridge']],
];
