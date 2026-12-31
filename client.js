window.__ModuleLoader__.load({
  id: 'dshm-swipe-close',
  factory() {
    const LEFT = '[data-shortcut-modal="sidebar"][aria-modal="true"], [data-sidebar-mask]';
    const RIGHT = '[data-sidebar-right-panel][data-sidebar-right-open]';
    const CHAT = '[data-conversation-content][data-conversation-session]';
    const SKIP = [
      'input','textarea','select','[contenteditable]:not([contenteditable="false"])',
      '[role="textbox"]','[role="slider"]','[role="menu"]','[role="listbox"]',
      '[inert]','[data-composer-seat]','[data-message-attachments]','[data-conversation-tabs]',
      '[data-sidebar-terminal]','[data-terminal-input]','[data-conversation-variant="embedded"]',
      'iframe','object','embed','canvas','video','audio','img','picture','pre','table',
      '[data-document-zoom-mode]','[data-document-preview]','[data-textpreview-state]',
      '.xterm','.cm-editor','.monaco-editor','[role="separator"]','[role="tab"]'
    ].join(',');

    function scrollsHorizontally(el, region) {
      for (let p = el; p && p !== region; p = p.parentElement) {
        if (p.scrollWidth > p.clientWidth + 2 && /^(auto|scroll|overlay)$/.test(getComputedStyle(p).overflowX)) return true;
      }
      return false;
    }

    // Only the narrow drawer layout. A collapsed mobile right panel still
    // occupies the DOM, so use the service state, not its column width.
    function locate(el, right) {
      const frame = el?.closest?.('[data-sidebar-drawer]');
      if (!frame || el.closest(SKIP) || el.isContentEditable || window.getSelection()?.isCollapsed === false) return;
      const modal = el.closest('[role="dialog"], [aria-modal="true"]');
      const leftOpen = !frame.hasAttribute('data-sidebar-collapsed');
      let kind, region, session;
      if (leftOpen) {
        kind = 'left'; region = el.closest(LEFT);
      } else {
        session = right.mounted.getSnapshot();
        if (!session) return;
        // The session can be current before its panel store is ready.
        if (right.commandTarget && right.commandTarget(null)?.sessionId !== session) return;
        if (right.isExpanded()) {
          kind = 'right'; region = el.closest(RIGHT);
          if (region?.getAttribute('data-sidebar-right-session') !== session) return;
        } else {
          kind = 'chat'; region = el.closest(CHAT);
          if (region?.getAttribute('data-conversation-session') !== session || el.closest('[data-rightbar-col]')) return;
        }
      }
      if (!region || (modal && modal !== region) || scrollsHorizontally(el, region)) return;
      return {kind, region, session};
    }

    function action(kind, dx) {
      if (kind === 'chat') return dx > 0 ? 'openLeft' : 'openRight';
      if (kind === 'left' && dx < 0) return 'closeLeft';
      if (kind === 'right' && dx > 0) return 'closeRight';
    }

    function perform(ctx, command) {
      const right = ctx.sidebarRight;
      if (command === 'closeLeft' || command === 'openLeft') ctx.layout.toggleSidebar();
      else if (right.isExpanded() === (command === 'closeRight')) right.toggleExpanded();
    }

    function bind(surface, locateTarget, performAction) {
      let start, pending;
      function cancel() {
        start = undefined;
        if (pending !== undefined) surface.clearTimeout(pending);
        pending = undefined;
      }
      function begin(e) {
        cancel();
        if (e.touches.length !== 1 || e.defaultPrevented) return;
        const t = e.touches[0];
        if (t.clientX < 24 || t.clientX > surface.innerWidth - 24) return;
        const hit = locateTarget(e.target);
        if (hit) start = {...hit, el:e.target, id:t.identifier, x:t.clientX, y:t.clientY, time:e.timeStamp};
      }
      function track(t, time, final) {
        if (!start || !t || t.identifier !== start.id) return cancel();
        const dx = t.clientX - start.x, ax = Math.abs(dx), ay = Math.abs(t.clientY - start.y);
        if (time - start.time > 900 || (ay >= 12 && ay >= ax)) return cancel();
        if (ax >= 12) {
          const dir = Math.sign(dx);
          if (start.dir && start.dir !== dir) return cancel();
          start.dir = dir;
        }
        if (final && ax >= (start.kind === 'chat' ? 68 : 56) && ax >= ay * 1.6) return action(start.kind, dx);
      }
      function move(e) {
        if (!start) return;
        if (e.defaultPrevented || e.touches.length !== 1) return cancel();
        track(e.touches[0], e.timeStamp, false);
      }
      function current(first) {
        if (!first.region.isConnected) return false;
        const hit = locateTarget(first.el);
        return hit?.region === first.region && hit.kind === first.kind && hit.session === first.session;
      }
      function end(e) {
        if (!start) return;
        const first = start;
        const cmd = !e.defaultPrevented && !e.touches.length && track(e.changedTouches[0], e.timeStamp, true);
        start = undefined;
        if (!cmd || !current(first)) return;
        // Preserve the native right swipe. Do not toggle a second time if
        // the shell already opened the drawer or navigation changed.
        if (cmd === 'openLeft') {
          pending = surface.setTimeout(() => {
            pending = undefined;
            if (!e.defaultPrevented && current(first)) performAction(cmd);
          }, 120);
          return;
        }
        if (e.cancelable) e.preventDefault();
        performAction(cmd);
      }
      const handlers = {touchstart:begin, touchmove:move, touchend:end, touchcancel:cancel,
        contextmenu:cancel, blur:e => { if (e.target === surface) cancel(); }, pagehide:cancel, resize:cancel};
      for (const [name, fn] of Object.entries(handlers)) {
        surface.addEventListener(name, fn, {capture:true, passive:name !== 'touchend'});
      }
      return () => {
        cancel();
        for (const [name, fn] of Object.entries(handlers)) surface.removeEventListener(name, fn, true);
      };
    }
    return {
      inject: ['layout', 'sidebarRight'],
      apply(ctx) {
        ctx.effect(() => bind(window, el => locate(el, ctx.sidebarRight), cmd => perform(ctx, cmd)));
      }
    };
  }
});
