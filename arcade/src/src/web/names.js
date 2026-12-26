// Asking whose game or whose score it is: the names this arcade knows as one tap, or a new one.
import { me } from './api.js';
import { state } from './state.js';
import { html, raw } from './dom.js';

const known = () => [...new Set([me.name, ...state.names].filter(Boolean))].slice(0, 7);

/**
 * On an order (`now` false) a name is one of the things chosen before the form is sent. After a go it's all that's asked, so
 * each name is a button that settles it: an arrow key goes past the others without signing for them.
 */
export function askName(question, { chosen = me.name, now = true } = {}) {
  const all = known(),
    only = !all.length;
  const plate = (n, words) =>
    now
      ? html`<button type="button" name="who" value="${n}"><span>${words}</span></button>`
      : html`<label><input type="radio" name="who" value="${n}" ${n && n === chosen && raw(' checked')} /><span>${words}</span></label>`;
  const skip = now && html`<button type="button" class="link skip">Not now</button>`;
  return html`<fieldset class="who">
    <legend>${question}</legend>
    ${!only && html`<div class="plates">${all.map((n) => plate(n, n))}${plate('', 'Someone new')}${skip}</div>`}
    <div class="new-name" ${only ? '' : raw(' hidden')}>
      <input
        name="newname"
        maxlength="16"
        autocomplete="off"
        autocapitalize="words"
        enterkeyhint="done"
        placeholder="Your name"
        aria-label="Your name"
      />${now && html`<button class="btn ply" type="submit">OK</button>`}${only && skip}
    </div>
  </fieldset>`;
}
const openNew = (form, fresh) => {
  form.querySelector('.new-name').hidden = !fresh;
  if (fresh) form.newname.focus();
};
/** On an order: open the box for a new name when that's what is chosen. */
export function hearNew(form) {
  form.onchange = (e) => {
    if (e.target.name === 'who') openNew(form, !e.target.value);
  };
}
/** After a go: calls done(name) once there is one, or skip(). */
export function hearName(form, done, skip) {
  form.onclick = (e) => {
    const b = e.target.closest('button');
    if (b?.name === 'who') b.value ? done(b.value) : openNew(form, true);
    else if (b?.classList.contains('skip')) skip();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const n = form.newname.value.trim();
    if (n) done(n);
    else form.newname.focus();
  };
}
export const nameIn = (form) => (form.querySelector('[name=who]:checked')?.value || form.newname?.value || '').trim();
