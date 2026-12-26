// Escape first closes an open option list, then the dialog around it.
export const keepOpenForPicker = (event) => {
  if (document.activeElement?.closest('[data-open]')) event.preventDefault();
};
