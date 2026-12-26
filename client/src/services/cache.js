// Answers from this visit. A page opened again shows them at once and is
// refreshed right after, so nothing waits for a request it already made.
const answers = new Map();
const most = 80;
export const recall = (key) => answers.get(key);
export function remember(key, data) {
  answers.delete(key);
  answers.set(key, data);
  if (answers.size > most) answers.delete(answers.keys().next().value);
}
/** One person's records are never shown to the next. */
export const forget = () => answers.clear();
