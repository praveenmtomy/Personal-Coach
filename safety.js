// Report and block: the words and choices. What they do is in backend/google-sheet-sync.gs.
export const on = () => { try { return localStorage.getItem('safety') === '1'; } catch { return false; } }; // the Sheet script knows them
export const REASONS = [['rude', 'Rude or bullying'], ['sexual', 'Sexual or nude'], ['violent', 'Violent or a threat'], ['spam', 'Spam or a scam'], ['other', 'Something else']];
const row = (id, icon, title, sub) => `<button class="g-row" id="${id}"><span class="g-ri" aria-hidden="true">${icon}</span><span><b>${title}</b><small>${sub}</small></span><i class="chev" aria-hidden="true">›</i></button>`;
export const menuHtml = (t, first, { esc }) => `${t.text ? `<p class="sf-q">${esc(t.text)}</p>` : ''}
    ${row('sf-report', '🚩', t.kind === 'person' ? `Report ${esc(first)}` : `Report this ${esc(t.what)}`, 'Tell us if something is wrong')}
    ${row('sf-block', '🚫', `Block ${esc(first)}`, 'Stop seeing each other in your groups')}`;
export const reportHtml = (first, { esc }) => `<p class="lbl">What's wrong?</p>
    <div class="sf-why" role="radiogroup" aria-label="What's wrong?">${REASONS.map(([k, l]) => `<button type="button" class="chip" role="radio" aria-checked="false" data-why="${k}">${l}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="sf-also"> <span>Also block ${esc(first)}</span></label>
    <button class="btn primary wide" id="sf-send">Send report</button>
    <p class="kv">Your report goes to the person who runs FitBurrow, not to your group. ${esc(first)} isn't told who sent it. If someone is in danger, call your local emergency number.</p>`;
export const blockHtml = (first, owner, { esc }) => `<ul class="sf-list"><li>You won't see each other's messages, photos or activity in any group.</li><li>${esc(first)} isn't told.</li><li>You can undo it in Settings, under People I blocked.</li></ul>
    <button class="btn danger wide" id="sf-go">Block ${esc(first)}</button>
    ${owner ? `<p class="kv">Others in the group still see ${esc(first)}. To take someone out of the group, use Group settings.</p>` : ''}`;
export const blockedHtml = (l, { esc }) => (l.length ? l.map((x) => `<div class="row between"><span>${esc(x.name)}</span><button class="btn small" data-unblock="${esc(x.id)}">Unblock</button></div>`).join('') : '<p>You haven\'t blocked anyone.</p>');
