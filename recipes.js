// What's cooking: meal photos, and "Our recipes", a book each group fills together.
// A meal photo goes after a few days like any other; a saved recipe stays until someone takes it out.
export const HOW_MAX = 2000;
// "How is it made?": say it, type it, or a photo of the card or cookbook page. All of it is optional.
export const howHtml = (s, h) => `<div><p class="lbl">How is it made? <small>optional</small></p>
    <div class="tnote-own"><textarea class="ta" name="how" rows="4" maxlength="${HOW_MAX}" placeholder="Say or type it in your own words…" aria-label="How is it made?">${h.esc(s.how)}</textarea>${h.mic}</div>
    ${s.howImg ? `<img class="ph-prev rc-how" src="${s.howImg}" alt="Photo of the recipe"><button type="button" class="btn small" data-howoff>Remove this photo</button>`
    : '<label class="btn wide rc-pic">📷 Or add a photo of the recipe<input type="file" class="how-in" accept="image/*" hidden></label>'}</div>`;
export const dishHtml = (val, h) => `<label class="lbl" for="dish">What's cooking?</label><span class="field rc-dish"><input id="dish" name="dish" maxlength="60" value="${h.esc(val)}" placeholder="Such as chickpea curry" autocomplete="off" enterkeyhint="done"></span>`;
export function listHtml(l, h) {
  if (!l.length) return '<div class="rc-none"><span aria-hidden="true">🍲</span><p><b>Nothing here yet</b></p><p class="kv">Add a family favourite, or open someone\'s meal photo and tap "Save to Our recipes".</p></div>';
  return l.map((r) => `<button class="g-row rc" data-rc="${h.esc(r.id)}">${r.thumb ? `<img src="${h.esc(r.thumb)}" alt="">` : '<span class="g-ri" aria-hidden="true">🍲</span>'}<span><b>${h.esc(r.title)}</b><small>From ${h.esc(r.mine ? 'you' : r.by)}${r.hearts ? ` · ❤️ ${r.hearts}` : ''}</small></span><i class="chev" aria-hidden="true">›</i></button>`).join('');
}
export function viewHtml(r, h) {
  const none = !r.how && !r.howImg;
  return `${r.image ? `<div class="prot ph-view ph-bg" style="background-image:url(&quot;${r.image}&quot;)"></div>` : ''}
    <p class="kv">From ${h.esc(r.mine ? 'you' : r.by)}</p>
    <button class="rx ${r.loved ? 'on' : ''}" id="rc-love" aria-pressed="${!!r.loved}" aria-label="Love it">❤️ <small>${r.hearts || 'Love it'}</small></button>
    ${r.how ? `<h3 class="h3">How it's made</h3><p class="rc-t">${h.esc(r.how)}</p>` : ''}${r.howImg ? `<img class="ph-prev" src="${r.howImg}" alt="Photo of the recipe">` : ''}
    ${none && !r.edit ? `<p class="kv">${h.esc(r.by)} hasn't said how it's made yet. Ask in the chat!</p>` : ''}
    ${r.edit ? `<button class="btn ${none ? 'primary' : ''} wide" id="rc-edit">${none ? '＋ Add how it\'s made' : 'Change this recipe'}</button>` : ''}
    <button class="btn wide" id="rc-made">🍳 I made this! Share a photo</button>
    ${r.remove ? '<button class="linkish rc-off" id="rc-off">Take it out of Our recipes</button>' : ''}`;
}
