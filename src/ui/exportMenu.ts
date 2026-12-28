import { exportProceduralGLB } from '../exportGlb';
import type { ExportTarget } from '../types';
import { byId, msgEl } from './dom';

export function bindExportMenu(): void {
  // Corner Export .GLB menu
  const exportToggle = byId<HTMLButtonElement>('export-toggle');
  const exportMenu = byId<HTMLDivElement>('export-menu');
  exportToggle.onclick = () => {
    exportMenu.hidden = !exportMenu.hidden;
  };
  document.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((btn) => {
    btn.onclick = async () => {
      const target = btn.dataset.export as ExportTarget;
      const orig = exportToggle.textContent;
      exportToggle.textContent = 'Exporting...';
      try {
        const filename = await exportProceduralGLB(target);
        msgEl.textContent = `Downloaded ${filename}`;
        setTimeout(() => {
          if (msgEl.textContent === `Downloaded ${filename}`) msgEl.textContent = '';
        }, 2200);
      } catch (err) {
        console.error('GLB export failed', err);
        msgEl.textContent = 'GLB export failed';
      } finally {
        exportToggle.textContent = orig;
        exportMenu.hidden = true;
      }
    };
  });
}
