import { t } from '../i18n';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export interface Modal {
  body: HTMLElement;
  close(): void;
}

/** A native <dialog>: Escape and the close button dismiss it, focus returns to the opener. */
export function openModal(title: string, onClose?: () => void): Modal {
  const dialog = el('dialog', 'modal');
  const head = el('div', 'modal-head');
  const heading = el('h2', undefined, title);
  const closeButton = el('button', 'modal-close', '✕');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', t('common.close'));
  head.append(heading, closeButton);
  const body = el('div', 'modal-body');
  dialog.append(head, body);
  document.body.append(dialog);

  const close = (): void => {
    if (dialog.open) dialog.close();
  };
  closeButton.addEventListener('click', close);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close(); // click on the backdrop
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    onClose?.();
  });
  dialog.showModal();
  return { body, close };
}

/** Saves text or a JSON string as a file through a temporary link. */
export function downloadFile(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = el('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readFileText(file: File): Promise<string> {
  return file.text();
}
