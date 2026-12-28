import { byId } from './ui/dom';

export interface ControlHooks {
  held: () => number;
  apply: (next: number) => void;
  press: (bit: number, on: boolean) => void;
  menuOpen: () => boolean;
  closeMenu: () => void;
  togglePause: () => void;
  toggleAudioMute: () => void;
  toggleRadio: () => void;
}

export function bindControls(c: ControlHooks): void {
  const keyMap: Record<string, number> = {
    ArrowLeft: 1,
    a: 1,
    A: 1,
    ArrowRight: 2,
    d: 2,
    D: 2,
    ArrowUp: 4,
    w: 4,
    W: 4,
    ArrowDown: 8,
    s: 8,
    S: 8,
    Shift: 16,
    n: 16,
    N: 16,
  };

  window.addEventListener('keydown', (e) => {
    if (keyMap[e.key] && !c.menuOpen()) {
      e.preventDefault();
      if (!e.repeat) c.press(keyMap[e.key], true);
    } else if (e.key === ' ' && !c.menuOpen()) {
      e.preventDefault();
      c.togglePause();
    } else if (e.key === 'Escape' && c.menuOpen()) {
      c.closeMenu();
    } else if ((e.key === 'm' || e.key === 'M') && !e.repeat) {
      c.toggleAudioMute();
    } else if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
      c.toggleRadio();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (keyMap[e.key]) c.press(keyMap[e.key], false);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((btn) => {
    const bit = Number(btn.dataset.k);
    btn.onpointerdown = (e) => {
      btn.setPointerCapture(e.pointerId);
      btn.classList.add('active');
      c.press(bit, true);
    };
    const release = () => {
      btn.classList.remove('active');
      c.press(bit, false);
    };
    btn.onpointerup = btn.onpointercancel = release;
  });

  {
    const pad = byId('stick');
    const knob = pad.firstElementChild as HTMLElement;
    let activeId: number | null = null;
    const move = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect();
      const R = r.width / 2;
      let x = (e.clientX - r.left - R) / R;
      let y = (e.clientY - r.top - R) / R;
      const len = Math.max(1, Math.hypot(x, y));
      x /= len;
      y /= len;
      knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`;
      const q = Math.abs(x) < 0.12 ? 0 : Math.round(x * 10);
      c.apply((c.held() & 31) | (q ? (q + 16) << 5 : 0));
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      knob.style.transform = '';
      c.apply(c.held() & 31);
    };
    pad.onpointerdown = (e) => {
      activeId = e.pointerId;
      pad.setPointerCapture(activeId);
      move(e);
    };
    pad.onpointermove = (e) => {
      if (e.pointerId === activeId) move(e);
    };
    pad.onpointerup = pad.onpointercancel = end;
  }
}
