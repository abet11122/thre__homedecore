/** Runs in the browser. The article part of the post form; markup in ArticleEditor.astro. */
import { splitArticle, MAX_ARTICLE_PHOTOS, type Photo, type Segment } from '../../lib/article';
import { imageUrl } from '../../lib/images';
import { UNREADABLE } from '../../lib/photo';

/** A photo in the form: chosen on this computer, already stored, or both. */
export interface Picture {
  file?: File;
  /** Set once it is stored, so saving a second time doesn't upload it again. */
  stored?: Omit<Photo, 'alt'>;
  /** This browser can't read the file. */
  broken?: boolean;
}

export function showPicture(img: HTMLImageElement, picture: Picture, onBroken: () => void) {
  if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
  img.src = picture.file ? URL.createObjectURL(picture.file) : imageUrl(picture.stored!.url, 640);
  img.onerror = () => {
    if (!picture.file) return;
    picture.broken = true;
    onBroken();
  };
}

interface Options {
  onChange(): void;
  /** Show a message at the field with this id, or clear it with ''. */
  onError(id: string, message: string): void;
  onUseAsCover(picture: Picture, alt: string): { picture: Picture; alt: string } | undefined;
}

type Field = HTMLInputElement | HTMLTextAreaElement;

export function articleEditor(root: HTMLElement, { onChange, onError, onUseAsCover }: Options) {
  const list = root.querySelector<HTMLElement>('[data-blocks]')!;
  const undo = root.querySelector<HTMLButtonElement>('[data-undo]')!;
  const pictures = new WeakMap<Element, Picture>();
  let lastId = 0;
  /** Where the owner was last typing. New parts go there. */
  let caret: { block: Element; at: number } | undefined;
  let removed: { block: Element; before: Element | null } | undefined;

  const all = () => [...list.children];
  const fieldOf = (block: Element) => block.querySelector<Field>('textarea, input')!;
  const isEmptyText = (block: Element | null | undefined) =>
    block instanceof HTMLElement && block.dataset.type === 'text' && !fieldOf(block).value.trim();

  function make(type: Segment['type'], value = '', picture?: Picture): Element {
    const template = root.querySelector<HTMLTemplateElement>(`[data-template="${type}"]`)!;
    const block = (template.content.cloneNode(true) as DocumentFragment).firstElementChild!;
    const field = fieldOf(block);
    field.value = value;
    if (picture) {
      field.id = `part-${++lastId}`;
      const error = block.querySelector('.field-error')!;
      error.id = `${field.id}-error`;
      field.setAttribute('aria-describedby', error.id);
      setPicture(block, picture);
    }
    return block;
  }

  function setPicture(block: Element, picture: Picture) {
    pictures.set(block, picture);
    showPicture(block.querySelector('img')!, picture, () => onError(fieldOf(block).id, UNREADABLE));
  }

  function rememberCaret(field: Element | null) {
    const block = field?.closest('.block');
    if (block && list.contains(block) && field === fieldOf(block)) {
      caret = { block, at: (field as Field).selectionStart ?? 0 };
    }
  }

  /** Put parts after the paragraph the owner was last in, or at the end. */
  function insert(blocks: Element[]) {
    rememberCaret(document.activeElement);
    const here = caret?.block.isConnected ? caret.block : list.lastElementChild;
    if (!here) list.append(...blocks);
    else if (isEmptyText(here)) here.before(...blocks);
    else {
      const field = fieldOf(here);
      const gap = caret?.block === here && field instanceof HTMLTextAreaElement
        ? /\n\s*\n/.exec(field.value.slice(caret.at))
        : null;
      if (gap) {
        const end = caret!.at + gap.index;
        const rest = field.value.slice(end).trim();
        field.value = field.value.slice(0, end).trimEnd();
        if (rest) here.after(make('text', rest));
      }
      here.after(...blocks);
    }
    caret = undefined;
    changed();
  }

  function changed() {
    tidy();
    onChange();
  }

  /** The first part can't move up, the last can't move down. */
  function tidy() {
    const blocks = all();
    blocks.forEach((block, i) => {
      block.querySelector<HTMLButtonElement>('[data-action=up]')!.disabled = i === 0;
      block.querySelector<HTMLButtonElement>('[data-action=down]')!.disabled = i === blocks.length - 1;
    });
    grow();
  }

  /** Text boxes are as tall as their text. Newer browsers do this in CSS. */
  function grow() {
    if (CSS.supports('field-sizing', 'content')) return;
    list.querySelectorAll('textarea').forEach((area) => {
      area.style.height = 'auto';
      area.style.height = `${area.scrollHeight}px`;
    });
  }

  function addPhotos(files: File[]) {
    if (files.length === 0) return;
    const room = MAX_ARTICLE_PHOTOS - list.querySelectorAll('[data-type=photo]').length;
    const blocks = files.slice(0, room).map((file) => make('photo', '', { file }));
    onError('content', files.length > room ? `An article can have ${MAX_ARTICLE_PHOTOS} photos. ${files.length - room} left out.` : '');
    if (blocks.length === 0) return;
    insert(blocks);
    caret = { block: blocks.at(-1)!, at: 0 };
    blocks[0].scrollIntoView({ block: 'nearest' });
  }

  function addWriting(type: 'text' | 'heading') {
    rememberCaret(document.activeElement);
    const here = caret?.block.isConnected ? caret.block : list.lastElementChild;
    // An empty text box is already waiting there.
    const block = type === 'text' && isEmptyText(here) ? here! : make(type);
    if (block !== here) insert([block]);
    fieldOf(block).focus();
  }

  /* Events ------------------------------------------------------------ */

  list.addEventListener('focusout', (event) => rememberCaret(event.target as Element));
  list.addEventListener('input', grow);

  // Enter would save the form. Here it means "go on writing".
  list.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement) || event.isComposing) return;
    event.preventDefault();
    const block = event.target.closest('.block')!;
    const next = block.nextElementSibling;
    if (next instanceof HTMLElement && next.dataset.type === 'text') return fieldOf(next).focus();
    const text = make('text');
    block.after(text);
    changed();
    fieldOf(text).focus();
  });

  list.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-action]');
    const block = button?.closest('.block');
    if (!button || !block) return;
    const { action } = button.dataset;
    if (action === 'up') block.previousElementSibling!.before(block);
    if (action === 'down') block.nextElementSibling!.after(block);
    if (action === 'cover') {
      const field = fieldOf(block);
      const old = onUseAsCover(pictures.get(block)!, field.value);
      onError(field.id, '');
      if (!old) block.remove();
      else {
        field.value = old.alt;
        setPicture(block, old.picture);
      }
    }
    if (action === 'remove') {
      const near = block.nextElementSibling ?? block.previousElementSibling;
      removed = isEmptyText(block) ? undefined : { block, before: block.nextElementSibling };
      undo.hidden = !removed;
      block.remove();
      if (removed) undo.focus();
      else if (near) fieldOf(near).focus();
      if (list.childElementCount === 0) list.append(make('text'));
    }
    changed();
    if (action === 'up' || action === 'down') {
      block.scrollIntoView({ block: 'nearest' });
      (button.disabled ? fieldOf(block) : button).focus({ preventScroll: true });
    }
  });

  undo.addEventListener('click', () => {
    const { block, before } = removed!;
    list.insertBefore(block, before?.isConnected ? before : null);
    removed = undefined;
    undo.hidden = true;
    changed();
    fieldOf(block).focus();
  });

  root.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((button) =>
    button.addEventListener('click', () => addWriting(button.dataset.add as 'text' | 'heading'))
  );
  const picker = root.querySelector<HTMLInputElement>('[data-photos] input')!;
  picker.addEventListener('change', () => {
    addPhotos([...(picker.files ?? [])]);
    picker.value = '';
  });
  root.addEventListener('paste', (event) => {
    const files = [...(event.clipboardData?.files ?? [])];
    if (files.length === 0) return;
    event.preventDefault();
    addPhotos(files);
  });
  onDropFiles(root, addPhotos);

  /* Start ------------------------------------------------------------- */

  for (const part of splitArticle(root.dataset.content)) {
    list.append(part.type === 'photo' ? make('photo', part.photo.alt, { stored: part.photo }) : make(part.type, part.text));
  }
  if (list.childElementCount === 0) list.append(make('text'));
  tidy();

  return {
    addPhotos,
    /** The photos with the id of their field and what they show. */
    photos: () =>
      all().flatMap((block) => {
        const picture = pictures.get(block);
        return picture ? [{ picture, id: fieldOf(block).id, alt: fieldOf(block).value.trim() }] : [];
      }),
    /** The article as it is now. Photos that aren't stored yet have no address. */
    read: (): Segment[] =>
      all().flatMap((block): Segment[] => {
        const picture = pictures.get(block);
        const text = fieldOf(block).value.trim();
        if (picture) return [{ type: 'photo', photo: { ...(picture.stored ?? { url: '', width: null, height: null }), alt: text } }];
        return text ? [{ type: (block as HTMLElement).dataset.type as 'text' | 'heading', text }] : [];
      }),
  };
}

/** Let files be dropped on an element. Dragged text is left to the browser. */
export function onDropFiles(target: HTMLElement, onFiles: (files: File[]) => void) {
  for (const type of ['dragover', 'dragleave', 'drop'] as const) {
    target.addEventListener(type, (event) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      target.classList.toggle('is-over', type === 'dragover');
      if (type === 'drop') onFiles([...event.dataTransfer.files]);
    });
  }
}
