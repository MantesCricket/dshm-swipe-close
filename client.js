window.__ModuleLoader__.load({
  id: 'dshm-swipe-close',
  factory() {
    const OPEN = '[data-sidebar-drawer]:not([data-sidebar-collapsed])';
    const REGION = '[data-shortcut-modal="sidebar"][aria-modal="true"], [data-sidebar-mask]';
    const SKIP = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="slider"],[role="menu"],[role="listbox"],video,canvas,[inert]';

    function activeRegion(el) {
      const region = el?.closest?.(REGION);
      if (!region?.closest(OPEN) || el.closest(SKIP) || el.isContentEditable) return null;
      const modal = el.closest('[role="dialog"], [aria-modal="true"]');
      if (modal && modal !== region) return null;
      for (let p = el; p && p !== region; p = p.parentElement) {
        if (p.scrollWidth > p.clientWidth + 2 && /^(auto|scroll)$/.test(getComputedStyle(p).overflowX)) return null;
      }
      return region;
    }

    // Never cancel a scroll. Once the first deliberate motion goes vertical
    // or rightward, the rest of that touch cannot close the drawer.
    function bind(surface, regionFor, close) {
      let start;
      function cancel() { start = undefined; }
      function begin(e) {
        cancel();
        if (e.touches.length !== 1) return;
        const region = regionFor(e.target);
        if (!region) return;
        const t = e.touches[0];
        start = { region, id:t.identifier, x:t.clientX, y:t.clientY, time:e.timeStamp };
      }
      function track(t, time, final) {
        if (!start || !t || t.identifier !== start.id) return cancel();
        const dx = start.x - t.clientX, dy = Math.abs(t.clientY - start.y);
        if (time - start.time > 900 || dx < -12 || (dy >= 12 && dy >= dx)) return cancel();
        return final && dx >= 56 && dx >= dy * 1.6;
      }
      function move(e) {
        if (e.touches.length !== 1) return cancel();
        track(e.touches[0], e.timeStamp, false);
      }
      function end(e) {
        const first = start;
        const ok = first && !e.touches.length && track(e.changedTouches[0], e.timeStamp, true);
        cancel();
        if (!ok || !first.region.isConnected || regionFor(e.target) !== first.region) return;
        if (e.cancelable) e.preventDefault();
        close();
      }
      const handlers = {touchstart:begin, touchmove:move, touchend:end, touchcancel:cancel, contextmenu:cancel, blur:e => { if (e.target === surface) cancel(); }, pagehide:cancel};
      for (const [name, fn] of Object.entries(handlers)) {
        surface.addEventListener(name, fn, {capture:true, passive:name !== 'touchend'});
      }
      return () => {
        cancel();
        for (const [name, fn] of Object.entries(handlers)) surface.removeEventListener(name, fn, true);
      };
    }
    return {
      inject: ['layout'],
      apply(ctx) {
        ctx.effect(() => bind(window, activeRegion, () => ctx.layout.toggleSidebar()));
      }
    };
  }
});
