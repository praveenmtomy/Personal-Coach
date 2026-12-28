// Recovery near me: each tap opens a Google Maps search, which finds the closest places by itself.
// FitBurrow never asks for a location. The words work in any country; no key and no cost.
export const RECOVERY = [
  ['🧊', 'Cold plunge', 'cold plunge ice bath'],
  ['🧖', 'Sauna', 'sauna'],
  ['💆', 'Massage', 'sports massage'],
  ['🙆', 'Stretching', 'stretching studio'],
];
export const mapsUrl = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
export const RECOVERY_SAY = ['Cold plunge after this, who\'s in? 🧊', 'Sauna after this, who\'s in? 🧖', 'Stretch session later, who\'s coming? 🙆'];
// invite: '' hides the button (no groups yet), 'ask' offers it, 'sent' confirms it
export function recoveryHtml(invite, online = true) {
  return `<p class="sub">Tap one to see the closest places in Google Maps, with opening hours, reviews and directions.</p>
    ${online ? '' : '<div class="note">You\'re offline. The map will open once you have internet.</div>'}
    <div class="rc-grid">${RECOVERY.map(([e, name, q]) => `<a class="rc-i" href="${mapsUrl(q)}" target="_blank" rel="noopener noreferrer"><span aria-hidden="true">${e}</span><b>${name}</b><small>Opens Maps ↗</small></a>`).join('')}</div>
    ${invite === 'sent' ? '<p class="rc-sent" role="status">✓ Invite sent to your group chat</p>' : invite ? '<button type="button" class="btn primary wide" id="rc-invite">💬 Invite my group</button>' : ''}
    <div class="note rc-safe"><b>Is it right for you?</b> Heat and cold don't suit everyone. Check with your doctor before a sauna or cold plunge if you're pregnant or have a heart, blood pressure or circulation problem. Don't go after drinking alcohol. Get out if you feel dizzy or unwell.</div>`;
}
