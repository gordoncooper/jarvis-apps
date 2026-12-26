// Asking whose game or whose score it is: the names this arcade knows as one tap, or a new one.
import { me } from './api.js';
import { state } from './state.js';
import { html, raw } from './dom.js';

const known = () => [...new Set([me.name, ...state.names].filter(Boolean))].slice(0, 7);

/** ok: a button of its own, for where the name is all that's asked. */
export function askName(question, { chosen = me.name, ok = true } = {}) {
  const all = known(),
    only = !all.length;
  return html`<fieldset class="who">
    <legend>${question}</legend>
    ${
      !only &&
      html`<div class="plates">
        ${all.map((n) => html`<label><input type="radio" name="who" value="${n}" ${n === chosen && raw(' checked')} /><span>${n}</span></label>`)}
        <label><input type="radio" name="who" value="" class="someone" /><span>Someone new</span></label>
      </div>`
    }
    <div class="new-name" ${only ? '' : raw(' hidden')}>
      <input
        name="newname"
        maxlength="16"
        autocomplete="off"
        autocapitalize="words"
        enterkeyhint="done"
        placeholder="Your name"
        aria-label="Your name"
      />${ok && html`<button class="btn ply" type="submit">OK</button>`}
    </div>
  </fieldset>`;
}
/** Calls done(name) as soon as there is one; with now: false it only opens the box for a new name. */
export function hearName(form, done, { now = true } = {}) {
  const box = form.querySelector('.new-name'),
    field = form.newname;
  form.addEventListener('change', (e) => {
    if (e.target.name !== 'who') return;
    const fresh = !e.target.value;
    box.hidden = !fresh;
    if (fresh) field.focus();
    else if (now) done(e.target.value);
  });
  if (now)
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const n = field.value.trim();
      if (n) done(n);
      else field.focus();
    });
}
export const nameIn = (form) => (form.querySelector('[name=who]:checked')?.value || form.newname?.value || '').trim();
