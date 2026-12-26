import { api } from './api';
/** Saves a file the server creates, under the name it was given. */
export async function download(path, name) {
  const { data } = await api.get(path, { responseType: 'blob' });
  save(data, name);
}
export function save(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
