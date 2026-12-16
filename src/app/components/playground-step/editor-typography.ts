import type Editor from '../../../../ckeditor5-custom-build/build/ckeditor';
import type { Editor as CoreEditor } from '@ckeditor/ckeditor5-core';
import fonts from '../../utils/solution-fonts.json';
import { createFontPicker } from './editor-font-picker';

const legacySizes: Record<string, number> = { tiny: .7, small: .85, big: 1.4, huge: 1.8 };

// One size converter per editor instead of testing every span against 91
// separate size presets. CKEditor still reads the original named sizes.
class PointSizes {
  constructor(private editor: Pick<CoreEditor, 'conversion'>) {}

  init() {
    const valid = (value: unknown): value is string => {
      if (typeof value !== 'string' || !/^\d+pt$/.test(value)) return false;
      const points = parseInt(value, 10);
      return points >= fonts.min && points <= fonts.max;
    };
    this.editor.conversion.for('upcast').elementToAttribute({
      view: { name: 'span', styles: { 'font-size': /^\d+pt$/ } },
      model: {
        key: 'fontSize',
        value: (element: { getStyle(name: string): unknown }) => {
          const value = element.getStyle('font-size');
          return valid(value) ? value : null;
        },
      },
    });
    // One conversion handles both sides of a change, e.g. Big → 14pt → undo.
    this.editor.conversion.for('downcast').attributeToElement({
      model: 'fontSize',
      converterPriority: 'high',
      view: (value, { writer }) => {
        if (typeof value === 'string' && Object.hasOwn(legacySizes, value)) {
          return writer.createAttributeElement('span', { class: `text-${value}` }, { priority: 7 });
        }
        return valid(value) ? writer.createAttributeElement('span', { style: `font-size:${value}` }, { priority: 7 }) : null;
      },
    });
  }
}

export const editorFonts = {
  extraPlugins: [PointSizes],
  fontFamily: { options: ['default', ...Object.values(fonts.families)] },
};

// Match the default paragraph and heading styles in document-editor.css.
const blockPoints: Record<string, number> = { heading1: 24, heading2: 20, heading3: 17 };

// Focusing a toolbar field hides the browser selection. Paint CKEditor's
// existing range while the toolbar has focus, without changing the document.
function keepSelectionVisible(editor: Editor, panel: HTMLElement): void {
  if (!CSS.highlights || typeof Highlight === 'undefined') return;
  const highlights = CSS.highlights as HighlightRegistry & Map<string, Highlight>;
  const name = 'gsl-editor-selection';
  const view = editor.editing.view;
  let active: Highlight | undefined;
  function show() {
    const selection = view.document.selection;
    if (selection.isCollapsed || selection.isFake) return;
    const ranges = Array.from(selection.getRanges(), range => view.domConverter.viewRangeToDom(range));
    active = new Highlight(...ranges);
    highlights.set(name, active);
  }
  function clear() {
    if (active && highlights.get(name) === active) highlights.delete(name);
    active = undefined;
  }
  panel.addEventListener('focusin', show);
  panel.addEventListener('focusout', clear);
  editor.once('destroy', () => {
    clear();
    panel.removeEventListener('focusin', show);
    panel.removeEventListener('focusout', clear);
  });
}

/** Mount in the sticky panel, alongside CKEditor's responsive toolbar. The
 * model owns selection, formatting and undo. No polling or document scans. */
export function attachTypography(editor: Editor, fr: boolean): void {
  const toolbar = editor.ui.view.toolbar.element!;
  const size = editor.commands.get('fontSize')!;
  const family = editor.commands.get('fontFamily')!;
  const heading = editor.commands.get('heading')!;
  const group = document.createElement('div');
  group.className = 'type-tools';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', fr ? 'Police et taille' : 'Font and size');

  function label(control: HTMLElement, text: string) {
    control.title = text;
    control.setAttribute('aria-label', text);
  }
  const face = createFontPicker(editor, fr);
  const input = document.createElement('input');
  input.type = 'number';
  input.inputMode = 'numeric';
  input.min = String(fonts.min);
  input.max = String(fonts.max);
  input.step = '1';
  label(input, fr ? 'Taille de police en points' : 'Font size in points');
  input.title += ` (${fonts.min}–${fonts.max}) · ${fr ? 'Effacer pour rétablir' : 'Clear to reset'}`;
  const minus = document.createElement('button');
  const plus = document.createElement('button');
  minus.type = plus.type = 'button';
  minus.textContent = '−';
  plus.textContent = '+';
  label(minus, fr ? 'Réduire la taille' : 'Decrease font size');
  label(plus, fr ? 'Augmenter la taille' : 'Increase font size');
  group.append(face.element, minus, input, plus);
  toolbar.before(group);
  editor.ui.focusTracker.add(group);
  keepSelectionVisible(editor, toolbar.parentElement!);

  let editing = false;
  function points() {
    const base = blockPoints[String(heading.value)] ?? 13;
    if (!size.value) return base;
    return Math.round(base * legacySizes[size.value]) || parseInt(size.value, 10) || base;
  }
  function sync() {
    const value = points();
    if (!editing) input.value = String(value);
    input.disabled = !size.isEnabled;
    minus.disabled = !size.isEnabled || value <= fonts.min;
    plus.disabled = !size.isEnabled || value >= fonts.max;
    face.sync(!!blockPoints[String(heading.value)]);
  }
  function apply(value: number | undefined, focus: boolean) {
    editing = false;
    if (size.isEnabled && (value === undefined || Number.isInteger(value) && value >= fonts.min && value <= fonts.max)) {
      editor.execute('fontSize', { value: value === undefined ? undefined : `${value}pt` });
    }
    sync();
    if (focus) editor.editing.view.focus();
  }
  function commit(focus: boolean) {
    if (editing) {
      // Clearing the field restores the current paragraph or heading size.
      apply(!input.value && !input.validity.badInput ? undefined : input.valueAsNumber, focus);
    } else if (focus) editor.editing.view.focus();
  }
  function adjust(delta: number) {
    const base = editing && input.validity.valid && input.value ? input.valueAsNumber : points();
    apply(base + delta, true);
  }
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => { editing = true; });
  input.addEventListener('blur', () => commit(false));
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      editing = false;
      sync();
      editor.editing.view.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      commit(true);
    }
  });
  // CKEditor maps Ctrl to Command on macOS. Comma and period use key codes.
  for (const [button, delta, code, key] of [[minus, -1, 188, ','], [plus, 1, 190, '.']] as const) {
    button.setAttribute('aria-keyshortcuts', `Control+Shift+${key} Meta+Shift+${key}`);
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => adjust(delta));
    editor.keystrokes.set(['Ctrl', 'Shift', code], (_event, cancel) => {
      if (!size.isEnabled) return;
      cancel();
      adjust(delta);
    });
  }
  for (const command of [family, size, heading]) {
    editor.listenTo(command, 'change:value', sync);
    editor.listenTo(command, 'change:isEnabled', sync);
  }
  editor.once('destroy', () => group.remove());
  sync();
}
