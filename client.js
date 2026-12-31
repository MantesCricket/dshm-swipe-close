window.__ModuleLoader__.load({
  id: 'dshm-swipe-close',
  factory(require) {
    const {useEffect} = require('react');
    const LEFT = '[data-shortcut-modal="sidebar"][aria-modal="true"]';
    const RIGHT = '[data-sidebar-right-panel][data-sidebar-right-open]';
    const CHAT = '[data-conversation-content][data-conversation-session]';
    const SKIP = [
      'input','textarea','select','[contenteditable]:not([contenteditable="false"])',
      '[role="textbox"]','[role="slider"]','[role="menu"]','[role="menuitem"]','[role="listbox"]',
      '[hidden]','[data-composer-seat]','[data-message-attachments]','[data-conversation-tabs]',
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

    function locate(el, first) {
      const frame = el?.closest?.('[data-sidebar-drawer]');
      if (!frame || el.closest(SKIP) || el.isContentEditable) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.containsNode(el, true)) return;
      const modal = el.closest('[role="dialog"], [aria-modal="true"]');
      const leftOpen = !frame.hasAttribute('data-sidebar-collapsed');
      const panel = el.closest(RIGHT);
      let kind, region, session;
      // A native right swipe can raise the drawer over the very panel we
      // started on. Only that already-tracked gesture can finish underneath.
      const covered = leftOpen && panel && first?.kind === 'right' && first.region === panel;
      if (!covered && el.closest('[inert]')) return;
      if (leftOpen && !covered) {
        kind = 'left'; region = el.closest(LEFT + ',[data-sidebar-mask]');
      } else if (panel) {
        kind = 'right'; region = panel;
        session = panel.getAttribute('data-sidebar-right-session');
      } else {
        if (el.closest('[data-rightbar-col]') || frame.querySelector(RIGHT)) return;
        kind = 'chat'; region = el.closest(CHAT);
        session = region?.getAttribute('data-conversation-session');
      }
      if (!region || (modal && modal !== region) || scrollsHorizontally(el, region)) return;
      if (el.closest('button,[role="button"],a[href],[aria-haspopup="menu"]') &&
          !(kind === 'left' && el.closest('[data-sidebar-scrollport]'))) return;
      return {kind, region, session, frame};
    }

    function press(root, selector) {
      const button = Array.from(root.querySelectorAll(selector)).find(b =>
        !b.disabled && !b.closest('[hidden],[inert]') && b.getClientRects().length);
      if (!button) return false;
      button.click();
      return true;
    }

    // Use the same controls as a tap. In particular the expand button sets
    // expanded=true, rather than blindly toggling a session service.
    function perform(cmd, {frame, region, session}) {
      if (cmd === 'openLeft') return void press(frame, 'button[data-sidebar-opener]');
      if (cmd === 'closeLeft') return void press(frame, LEFT + ' button[data-sidebar-toggle]');
      if (cmd === 'openRight') return void press(frame, 'button[data-sidebar-right-expand]');
      if (cmd !== 'closeRight') return;

      // Some shells also open the left drawer outside DOM propagation.
      // Reconcile only the single swipe, never a subsequent tap or session.
      const settle = closeSequence(() => press(frame, LEFT + ' button[data-sidebar-toggle]'),
        () => press(region, 'button[data-sidebar-right-toggle]'));
      function reconcile() {
        if (!frame.isConnected || !region.isConnected || !frame.matches('[data-sidebar-drawer]') ||
            region.closest('[hidden]') || region.getAttribute('data-sidebar-right-session') !== session) return dispose();
        settle(!frame.hasAttribute('data-sidebar-collapsed'), region.matches(RIGHT));
      }
      const observer = new MutationObserver(reconcile);
      observer.observe(frame, {attributeFilter:['data-sidebar-collapsed','data-sidebar-drawer']});
      const timer = window.setTimeout(dispose, 320);
      function dispose() { observer.disconnect(); window.clearTimeout(timer); }
      reconcile();
      return dispose;
    }

    function closeSequence(dismissLeft, closeRight) {
      let dismissed = false, closed = false;
      return (leftOpen, rightOpen) => {
        if (leftOpen) {
          if (!dismissed) dismissed = dismissLeft();
        } else if (!closed && rightOpen) closed = closeRight();
      };
    }

    function action(kind, dx) {
      if (kind === 'chat') return dx > 0 ? 'openLeft' : 'openRight';
      if (kind === 'left' && dx < 0) return 'closeLeft';
      if (kind === 'right' && dx > 0) return 'closeRight';
    }

    function bind(surface, locateTarget, performAction) {
      let start, pending, release;
      function cancel() {
        start = undefined;
        if (pending !== undefined) surface.clearTimeout(pending);
        pending = undefined;
        if (typeof release === 'function') release();
        release = undefined;
      }
      function begin(e, point, source, id) {
        cancel();
        if (!point || e.defaultPrevented || point.clientX < 24 || point.clientX > surface.innerWidth - 24) return;
        const el = e.target?.nodeType === 3 ? e.target.parentElement : e.target;
        const hit = locateTarget(el);
        if (hit) start = {...hit, el, source, id, x:point.clientX, y:point.clientY, time:e.timeStamp};
      }
      function current(first) {
        if (!first.region.isConnected) return false;
        const hit = locateTarget(first.el, first);
        return hit?.region === first.region && hit.kind === first.kind && hit.session === first.session;
      }
      function track(e, point, id, final) {
        if (!start) return;
        if (!point || id !== start.id || e.defaultPrevented || e.timeStamp - start.time > 900) return cancel();
        const dx = point.clientX - start.x, ax = Math.abs(dx), ay = Math.abs(point.clientY - start.y);
        if (!Number.isFinite(ax) || !Number.isFinite(ay)) return cancel();
        if (ay >= 12 && ay >= ax) return cancel();
        if (ax >= 12) {
          const dir = Math.sign(dx);
          if (start.dir && start.dir !== dir) return cancel();
          start.dir = dir;
        }
        const first = start;
        if (final) start = undefined;
        if (ax < (first.kind === 'chat' ? 68 : 56) || ax < ay * 1.6) return;
        const cmd = action(first.kind, dx);
        if (!cmd) return;
        if (cmd === 'openLeft') {
          if (!final || !current(first)) return;
          pending = surface.setTimeout(() => {
            pending = undefined;
            if (!e.defaultPrevented && current(first)) performAction(cmd, first);
          }, 120);
          return;
        }
        if ((final || !first.claimed) && !current(first)) return cancel();
        first.claimed = true;
        if (e.cancelable) e.preventDefault();
        if (cmd === 'closeRight') e.stopImmediatePropagation?.();
        if (final) release = performAction(cmd, first);
      }
      function touch(e, final) {
        if (start?.source !== 'touch') return;
        if (e.touches.length !== (final ? 0 : 1)) return cancel();
        const p = final ? e.changedTouches[0] : e.touches[0];
        track(e, p, p?.identifier, final);
      }
      // A physical contact can generate both streams. Once touchstart arrives
      // it owns the sequence, including after the browser sends pointercancel.
      const handlers = {
        pointerdown(e) {
          if (e.pointerType !== 'touch' || !e.isPrimary) return cancel();
          if (start?.source !== 'touch') begin(e, e, 'pointer', e.pointerId);
        },
        pointermove(e) { if (start?.source === 'pointer') track(e, e, e.pointerId, false); },
        pointerup(e) { if (start?.source === 'pointer') track(e, e, e.pointerId, true); },
        pointercancel() { if (start?.source === 'pointer') cancel(); },
        touchstart(e) {
          if (e.touches.length !== 1) return cancel();
          begin(e, e.touches[0], 'touch', e.touches[0].identifier);
        },
        touchmove:e => touch(e, false), touchend:e => touch(e, true), touchcancel:cancel,
        contextmenu:cancel, blur:e => { if (e.target === surface) cancel(); }, pagehide:cancel,
        resize:cancel, keydown:cancel
      };
      for (const [name, fn] of Object.entries(handlers)) {
        surface.addEventListener(name, fn, {capture:true, passive:!/move$|end$|up$/.test(name)});
      }
      return () => {
        cancel();
        for (const [name, fn] of Object.entries(handlers)) surface.removeEventListener(name, fn, true);
      };
    }
    function SwipeBridge() {
      useEffect(() => bind(window, locate, perform), []);
      return null;
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name:'shell.overlay', id:'dshm-swipe-close.v2.1'
        }, SwipeBridge));
      }
    };
  }
});
