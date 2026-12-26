import { api } from './api';
const size = 100;
// The list API pages at most 100 records. Sorting, exporting and combined
// filters need the whole set, so read it in small batches.
export async function collect(path, params = {}, { signal, max = 2000 } = {}) {
  const page = async (number) => {
    const { data } = await api.get(path, {
      params: { ...params, page: number, limit: size },
      signal,
    });
    return data.data;
  };
  const first = await page(1);
  if (Array.isArray(first)) return { items: first, total: first.length };
  const pages = Math.min(first.pagination.pages, max / size);
  const items = [...first.items];
  for (let start = 2; start <= pages; start += 4) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(4, pages - start + 1) }, (_, i) =>
        page(start + i),
      ),
    );
    items.push(...batch.flatMap((b) => b.items));
  }
  return { items, total: first.pagination.total };
}
