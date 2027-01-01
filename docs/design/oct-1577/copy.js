/* key, RU, EN. New texts of OCT-1577. */
const COPY = [
  ['edit.status.unsaved', 'Есть несохранённые изменения', 'You have unsaved changes', 1],
  ['edit.status.clean', 'Несохранённых изменений нет', 'No unsaved changes', 1],
  ['edit.refine.unsent.close_body', 'Если закрыть сейчас, текст пропадёт. Запись не изменится.', 'If you close now, the text is dropped. The entry won’t change.'],
  ['edit.refine.unsent.close', 'Закрыть без уточнения', 'Close without it'],
  ['edit.refine.unsent.close_offline', 'Нет связи — уточнение не дойдёт до ИИ. Если закрыть, текст пропадёт, а запись не изменится.', 'You’re offline, so the AI can’t get it. If you close, the text is dropped. The entry won’t change.'],
  ['edit.refine.unsent.close_limit', 'Лимит уточнений исчерпан. Если закрыть, текст пропадёт, а запись не изменится.', 'The refinement limit is reached. If you close, the text is dropped. The entry won’t change.'],
  ['edit.leave_existing.body_text', 'Иначе правки в этой записи пропадут. Текст уточнения не отправлен, он пропадёт в любом случае.', 'Otherwise your edits to this entry will be lost. The refinement wasn’t sent, so its text is dropped either way.'],
];
/* Shipped texts used as they are. */
const OLD = {
  done: ['Готово', 'Done'], save: ['Сохранить', 'Save'], saving: ['Сохраняем…', 'Saving…'], cancel: ['Отмена', 'Cancel'], del: ['Удалить запись', 'Delete entry'], close: ['Закрыть', 'Close'], stay: ['Остаться', 'Stay'],
  again: ['Распознать заново', 'Recognize again'], refine: ['Уточнить', 'Refine'], refining: ['Уточняем…', 'Refining…'], label: ['Что поправить?', 'What should I fix?'], undo: ['Вернуть', 'Undo'], undoRefine: ['Отменить', 'Undo'], updated: ['Список обновлён', 'List updated'],
  offNote: ['Нужна сеть\u00a0— отправим, когда появится', 'Needs a connection — we’ll send it when you’re online'], limNote: ['Лимит уточнений исчерпан\u00a0— поправьте вручную', 'Refinement limit reached — edit by hand'],
  askTitle: ['Сначала уточнить?', 'Refine first?'], blockTitle: ['Уточнение не отправлено', 'Refinement not sent'],
  saveBody: ['Если сохранить сейчас, список останется как есть, а текст пропадёт.', 'If you save now, the list stays as it is and the text is dropped.'], saveWithout: ['Сохранить без уточнения', 'Save without it'], saveAsIs: ['Сохранить как есть', 'Save as is'],
  saveOff: ['Нет связи — уточнение не дойдёт до ИИ. Запись сохранится как есть, текст пропадёт.', 'You’re offline, so the AI can’t get it. The entry is saved as it is and the text is dropped.'], saveLim: ['Лимит уточнений исчерпан. Запись сохранится как есть, текст пропадёт.', 'The refinement limit is reached. The entry is saved as it is and the text is dropped.'],
  leaveTitle: ['Сохранить изменения?', 'Save changes?'], leaveBody: ['Иначе правки в этой записи пропадут.', 'Otherwise your edits to this entry will be lost.'], leaveSave: ['Сохранить и выйти', 'Save and leave'], discard: ['Не сохранять', 'Don’t save'],
  sent: ['Отправлено · {name}', 'Sent · {name}'], keep: ['Осталась только ваша доля', 'Only your share is left'], keepMine: ['Оставить мою долю', 'Keep my share'],
  refT: ['Сервер не принял запись', 'The server didn’t accept this entry'], refB: ['Проверьте дату и время, затем сохраните снова или удалите запись.', 'Check the date and time, then save again or delete the entry.'],
};
