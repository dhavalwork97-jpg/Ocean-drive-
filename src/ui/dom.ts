export function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

export const scoreEl = byId('score');
export const msgEl = byId('msg');
export const comboBadgeEl = byId('combo-badge');
export const draftBadgeEl = byId('draft-badge');
export const spdEl = byId('v');
export const timeEl = byId('t');
export const seekEl = byId<HTMLInputElement>('seek');
export const playBtn = byId<HTMLButtonElement>('play');
export const modeSelect = byId<HTMLSelectElement>('mode');
export const trkSelect = byId<HTMLSelectElement>('trk');
export const wxSelect = byId<HTMLSelectElement>('wx');
export const resetBtn = byId<HTMLButtonElement>('reset');
export const muteBtn = byId<HTMLButtonElement>('mute-btn');
export const radioBtn = byId<HTMLButtonElement>('radio-btn');
export const nitroFillEl = byId('nitro-fill');
export const modeBadgeEl = byId('mode-badge');
export const progressPctEl = byId('progress-pct');
export const progressFillEl = byId('progress-fill');
export const playerPipEl = byId('player-pip');
export const finishCardEl = byId('finish-card');
export const finishPlaceEl = byId('finish-place');
export const finishRecordEl = byId('finish-record');
export const finishStatsEl = byId('finish-stats');
export const finishRetryBtn = byId<HTMLButtonElement>('finish-retry');
export const finishSwitchBtn = byId<HTMLButtonElement>('finish-switch');
export const finishMapsBtn = byId<HTMLButtonElement>('finish-maps');

// Hub Modal refs
export const hubBackdrop = byId('hub-backdrop');
export const menuOpenBtn = byId<HTMLButtonElement>('menu-open-btn');
export const hubCloseBtn = byId<HTMLButtonElement>('hub-close');
export const hubRaceBtn = byId<HTMLButtonElement>('hub-race-btn');
export const mapCardsEl = byId('map-cards');
export const carCardsEl = byId('car-cards');
export const paintSwatchesEl = byId('paint-swatches');
export const recordsHeadEl = byId('records-head');
export const recordsListEl = byId('records-list');

