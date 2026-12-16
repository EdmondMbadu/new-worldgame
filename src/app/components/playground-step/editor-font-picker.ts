import type Editor from '../../../../ckeditor5-custom-build/build/ckeditor';
import fonts from '../../utils/solution-fonts.json';

let pickerId = 0;
const stacks = ['', ...Object.values(fonts.families)];

/** Keep focus on one toolbar control while browsing. Only a confirmed choice
 * runs an editor command, so previews never reflow the draft or add undo steps. */
export function createFontPicker(editor: Editor, fr: boolean) {
  const family = editor.commands.get('fontFamily')!;
  const element = document.createElement('div');
  element.className = 'font-picker';
  const trigger = document.createElement('button');
  const label = document.createElement('span');
  const menu = document.createElement('div');
  menu.id = 'editor-fonts-' + ++pickerId;
  menu.hidden = true;
  menu.setAttribute('role', 'listbox');
  trigger.type = 'button';
  trigger.title = fr ? 'Police' : 'Font';
  trigger.setAttribute('role', 'combobox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', menu.id);
  menu.setAttribute('aria-label', trigger.title);
  trigger.append(label);
  element.append(trigger, menu);

  let selected = 0;
  let active = 0;
  let search = '';
  let lastKey = 0;
  const options = stacks.map((stack, index) => {
    const row = document.createElement('div');
    row.id = menu.id + '-' + index;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', 'false');
    row.textContent = stack.split(',')[0].replace(/'/g, '');
    row.style.fontFamily = stack;
    row.addEventListener('click', () => choose(index));
    menu.append(row);
    return row;
  });

  function sync(heading: boolean) {
    trigger.disabled = !family.isEnabled;
    if (trigger.disabled) close();
    const index = Math.max(0, stacks.indexOf(family.value || ''));
    const inherited = heading ? 'Instrument Serif' : 'DM Sans';
    if (selected === index && options[0].textContent === inherited) return;
    options[0].textContent = inherited;
    options[0].style.fontFamily = heading ? 'var(--lab-serif)' : 'var(--lab-sans)';
    options[selected].setAttribute('aria-selected', 'false');
    selected = index;
    options[selected].setAttribute('aria-selected', 'true');
    label.textContent = options[selected].textContent;
    label.style.fontFamily = options[selected].style.fontFamily;
    trigger.setAttribute('aria-label', trigger.title + ', ' + label.textContent);
  }

  function highlight(index: number) {
    options[active].classList.remove('active');
    active = index;
    const row = options[active];
    row.classList.add('active');
    trigger.setAttribute('aria-activedescendant', row.id);
    // Scroll only the menu, never the surrounding document.
    const end = row.offsetTop + row.offsetHeight;
    if (row.offsetTop < menu.scrollTop) menu.scrollTop = row.offsetTop;
    else if (end > menu.scrollTop + menu.clientHeight) menu.scrollTop = end - menu.clientHeight;
  }

  function open() {
    trigger.focus({ preventScroll: true });
    trigger.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    const rect = trigger.getBoundingClientRect();
    const above = rect.top - (editor.ui.viewportOffset.top || 0) - 14;
    const below = window.innerHeight - rect.bottom - 14;
    const upwards = below < menu.scrollHeight + 2 && above > below;
    menu.classList.toggle('above', upwards);
    menu.style.maxHeight = Math.max(0, upwards ? above : below) + 'px';
    highlight(selected);
  }

  function close() {
    if (menu.hidden) return;
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    search = '';
  }

  function choose(index: number) {
    if (!family.isEnabled || menu.hidden) return;
    close();
    editor.execute('fontFamily', { value: stacks[index] || undefined });
    editor.editing.view.focus();
  }

  function cancel() {
    close();
    editor.editing.view.focus();
  }

  // Keep the editor selection visible even when clicking inside the menu.
  menu.addEventListener('mousedown', event => event.preventDefault());
  trigger.addEventListener('blur', close);
  trigger.addEventListener('click', () => menu.hidden ? open() : cancel());
  trigger.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (key === 'Tab') return close();
    if (key === 'Escape' && !menu.hidden) {
      cancel();
    } else if (key === 'Enter' || key === ' ') {
      if (menu.hidden) open();
      else choose(active);
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      if (menu.hidden) open();
      else highlight((active + (key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    } else if (key === 'Home' || key === 'End') {
      if (menu.hidden) open();
      highlight(key === 'Home' ? 0 : options.length - 1);
    } else if (/^[a-z]$/i.test(key)) {
      if (menu.hidden) open();
      const letter = key.toLowerCase();
      search = event.timeStamp - lastKey < 700 ? search + letter : letter;
      lastKey = event.timeStamp;
      const match = options.findIndex(row => row.textContent!.toLowerCase().startsWith(search));
      if (match >= 0) {
        highlight(match);
      } else {
        // Pressing T repeatedly cycles through Times, Tahoma and Trebuchet.
        search = letter;
        for (let step = 1; step <= options.length; step++) {
          const next = (active + step) % options.length;
          if (options[next].textContent!.toLowerCase().startsWith(letter)) {
            highlight(next);
            break;
          }
        }
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  return { element, sync };
}
