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
      'iframe','object','embed','canvas','video','audio','img','picture','pre','code','table',
      '[data-dockkit-float]','[data-dockkit-divider]','[draggable="true"]:not([data-sidebar-scrollport] *)',
      '[data-document-zoom-mode]','[data-document-preview]','[data-textpreview-state]',
      '.xterm','.cm-editor','.monaco-editor','[role="separator"]','[role="tab"]'
    ].join(',');

    function scrollsHorizontally(el, region) {
      for (let p = el; p && p !== region; p = p.parentElement) {
        if (p.scrollWidth > p.clientWidth + 2 && /^(auto|scroll|overlay)$/.test(getComputedStyle(p).overflowX)) return true;
      }
      return false;
    }

    function activePanel(frame, session) {
      return Array.from(frame.querySelectorAll('[data-sidebar-right-panel]')).find(p =>
        !p.closest('[hidden]') && p.getAttribute('data-sidebar-right-session') === session);
    }

    function frameOf(target) {
      return target?.closest?.('[data-sidebar-drawer]');
    }
    function openerFrame(target) {
      return frameOf(target?.closest?.('button[data-sidebar-opener]'));
    }
    function rightOwner(frame) {
      const region = Array.from(frame.querySelectorAll(RIGHT)).find(p => !p.closest('[hidden]'));
      if (region) return {frame, region, session:region.getAttribute('data-sidebar-right-session')};
    }

    // Ownership is separate from drag recognition. Even an edge swipe or a
    // gesture owned by a document must not open the drawer behind the panel.
    function drawerGate(visible, valid, leftOpen, dismiss) {
      let owner;
      const closing = new WeakSet();
      function reset() { owner = undefined; }
      function begin(frame) { owner = frame && visible(frame); }
      function blocks(frame) {
        if (owner && !valid(owner)) reset();
        return !!frame && (owner?.frame === frame || !!visible(frame));
      }
      function reconcile(frame) {
        if (!leftOpen(frame)) { closing.delete(frame); return false; }
        if (!blocks(frame)) return false;
        if (closing.has(frame)) return true;
        closing.add(frame);
        if (dismiss(frame)) return true;
        closing.delete(frame);
        return false;
      }
      return {begin, blocks, reconcile, reset};
    }

    function installGate() {
      const gate = drawerGate(rightOwner, ({frame, region, session}) =>
        frame.isConnected && frame.matches('[data-sidebar-drawer]') && frame.contains(region) &&
        !region.closest('[hidden]') && region.getAttribute('data-sidebar-right-session') === session,
        frame => !frame.hasAttribute('data-sidebar-collapsed'),
        frame => press(frame, LEFT + ' button[data-sidebar-toggle]'));
      // A native layout toggle need not dispatch a DOM click. Watch only the
      // shell's open/close attributes; do not intercept content pointer events.
      const observer = new MutationObserver(records => {
        const frames = new Set(records.map(r => frameOf(r.target)));
        for (const frame of frames) if (frame?.isConnected) gate.reconcile(frame);
      });
      observer.observe(document.documentElement, {subtree:true, attributeFilter:[
        'data-sidebar-collapsed','data-sidebar-drawer','data-sidebar-right-open','data-rightbar-fullscreen'
      ]});
      for (const frame of document.querySelectorAll('[data-sidebar-drawer]')) gate.reconcile(frame);
      return {gate, disconnect:() => observer.disconnect()};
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
      const covered = leftOpen && first?.dir === 1 && first.frame === frame && first.region.contains(el);
      if (!covered && el.closest('[inert]')) return;
      if (leftOpen && !covered) {
        kind = 'left'; region = el.closest(LEFT + ',[data-sidebar-mask]');
      } else if (panel) {
        kind = 'right'; region = panel;
        session = panel.getAttribute('data-sidebar-right-session');
      } else {
        if (el.closest('[data-rightbar-col]')) return;
        kind = 'chat'; region = el.closest(CHAT);
        session = region?.getAttribute('data-conversation-session');
        if (!session || activePanel(frame, session)?.matches(RIGHT)) return;
      }
      if (!region || (modal && modal !== region) || scrollsHorizontally(el, region)) return;
      const control = el.closest('button,[role="button"],a[href],[aria-haspopup="menu"]');
      if (control && !(kind === 'left' && el.closest('[data-sidebar-scrollport]')) &&
          !(kind === 'chat' && control.matches('[data-disclosure-row]')) &&
          !(kind === 'right' && control.matches('button[data-sidebar-right-guide-entry],[data-files-entry] > div > button'))) return;
      return {kind, region, session, frame, control};
    }

    function press(root, selector, before) {
      const button = Array.from(root.querySelectorAll(selector)).find(b =>
        !b.disabled && !b.closest('[hidden],[inert]') && b.getClientRects().length);
      if (!button) return false;
      before?.();
      button.click();
      return true;
    }

    // The shell can open the left drawer outside DOM propagation. Never toggle
    // an already-open drawer again, or let a canceled flick open it instead.
    function perform(cmd, {frame, region, session, kind}, commit, before, gate) {
      const leftOpen = () => !frame.hasAttribute('data-sidebar-collapsed');
      const dismiss = () => cmd === 'closeRight' ? gate.reconcile(frame) :
        press(frame, LEFT + ' button[data-sidebar-toggle]', cmd === 'closeLeft' ? before : undefined);
      if (cmd === 'closeLeft') return !commit || !leftOpen() || dismiss();
      if (cmd === 'openRight') return !commit || press(frame, 'button[data-sidebar-right-expand]', before);
      if (cmd === 'openLeft' && commit) {
        if (gate.blocks(frame)) return false;
        if (!leftOpen()) return press(frame, 'button[data-sidebar-opener]', before);
        before(); // The native swipe already opened it.
        return true;
      }

      const settle = closeSequence(dismiss, () => press(region, 'button[data-sidebar-right-toggle]', before));
      function reconcile() {
        if (!frame.isConnected || !region.isConnected || !frame.matches('[data-sidebar-drawer]') ||
            region.closest('[hidden]') || region.getAttribute(kind === 'chat' ? 'data-conversation-session' :
              'data-sidebar-right-session') !== session) return dispose();
        settle(leftOpen(), commit && cmd === 'closeRight' && region.matches(RIGHT));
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

    // Distance is measured in the intended direction, including on a return
    // stroke. A pause must age out an earlier flick, not preserve its speed.
    function sample(g, distance, time) {
      const points = g.points;
      points.push({distance, time});
      while (points.length > 1 && time - points[0].time > 110) points.shift();
      // Prefer a deliberate return flick over the outbound motion before it.
      let from = points[0];
      for (let i = points.length - 2; i >= 0; i--) {
        if (time - points[i].time >= 20 && Math.abs(distance - points[i].distance) >= 20) {
          from = points[i];
          break;
        }
      }
      const dt = time - from.time;
      g.speed = dt >= 20 ? (distance - from.distance) / dt : 0;
      g.progress = Math.min(1, Math.max(0, distance / g.width));
    }
    function completes(g) {
      if (g.speed <= -0.55) return false;
      // A new drag that takes over a slide and pulls it all the way to
      // the stop should not spring back because the last stretch was short.
      if (g.origin > 0 && g.progress > 0 && g.origin + g.progress >= 1) return true;
      return g.progress >= 0.4 || (g.progress * g.width >= 36 && g.speed >= 0.55);
    }
    function position(left, opening, width, progress) {
      const visible = opening ? progress : 1 - progress;
      return {x:(left ? -1 : 1) * width * (1 - visible), opacity:visible * (left ? 1 : 0.6)};
    }

    // Distance sets the duration. Carry speed towards the destination into
    // the first tangent, but never let a fast flick consume the whole slide.
    function glide(width, from, commit, speed, reduced) {
      const end = Number(commit), remaining = Math.abs(end - from);
      if (reduced || !remaining) return {end, ms:0};
      const ms = Math.round(100 + 180 * Math.sqrt(remaining));
      const forward = commit ? speed : -speed;
      const slope = Math.max(0.45, Math.min(1.92, forward * ms / (width * remaining)));
      // Linear time axis, bounded starting velocity and zero velocity at rest.
      return {end, ms, curve:`cubic-bezier(0.333333,${slope / 3},0.666667,1)`};
    }

    function dragMotion(width, reduced, paint, settle, request, drop, origin = 0) {
      let raf, pending, drawn;
      function stop() {
        if (raf !== undefined) drop(raf);
        raf = undefined;
      }
      function move(p) {
        pending = p;
        if (raf === undefined) raf = request(() => {
          raf = undefined;
          drawn = pending;
          paint(drawn);
        });
      }
      function finish(commit, speed) {
        stop();
        const plan = glide(width, drawn ?? origin, commit, speed, reduced);
        if (drawn !== undefined || !plan.ms) return settle(plan);
        // A flick may start and finish between two paints. Let the pinned
        // origin reach a frame before changing the CSS transition target.
        raf = request(() => {
          raf = request(() => { raf = undefined; settle(plan); });
        });
      }
      return {move, finish, stop};
    }

    // Keep the shell's real nodes, including their scrolling and focus state.
    // Restore just the properties we borrowed, never the entire style attribute.
    function styles() {
      const saved = new Map();
      function set(node, key, value) {
        if (!node) return;
        if (!saved.has(node)) saved.set(node, new Map());
        const props = saved.get(node), s = node.style;
        if (!props.has(key)) props.set(key, [s.getPropertyValue(key), s.getPropertyPriority(key)]);
        s.setProperty(key, value, 'important');
      }
      function restore() {
        for (const [node, props] of saved) for (const [key, [value, priority]] of props) {
          if (value) node.style.setProperty(key, value, priority);
          else node.style.removeProperty(key);
        }
        saved.clear();
      }
      return {set, restore};
    }

    function preview(cmd, {frame, session, region, kind}, cancel, origin = 0) {
      const left = cmd.endsWith('Left'), opening = kind === 'chat';
      const mask = frame.querySelector('[data-sidebar-mask]');
      const drawer = mask?.nextElementSibling;
      const panel = left ? drawer : activePanel(frame, session);
      const width = panel?.offsetWidth || frame.clientWidth;
      // Translate docked cells together by the full width. Transforming their
      // common ancestor would also move fixed, independently floating windows.
      const cells = left ? (drawer?.querySelector('[data-shortcut-modal="sidebar"]') ? [drawer] : []) :
        Array.from(panel?.querySelectorAll('[data-dockkit-host="dock"],[data-dockkit-empty],[data-dockkit-divider]') || [])
          .filter(node => !node.closest('[hidden],[data-dockkit-float]'));
      if (!cells.length || !width) return {width:width || window.innerWidth};
      const {set, restore} = styles();
      // A cold tab's real body mounts on first open. Give its empty pane a
      // quiet placeholder without opening a file or starting a tab on preview.
      const cold = styles();
      if (cmd === 'openRight') for (const cell of cells) {
        const body = cell.querySelector('[data-dockkit-pane-body]');
        if (!body || body.querySelector('[data-sidebar-right-tab]')) continue;
        const ink = 'var(--dsw-alias-border-l3)';
        const bar = `linear-gradient(${ink},${ink})`;
        cold.set(body, 'background-image', [bar,bar,bar].join(','));
        cold.set(body, 'background-position', '20px 32px,20px 62px,20px 84px');
        cold.set(body, 'background-size', '38% 12px,78% 8px,58% 8px');
        cold.set(body, 'background-repeat', 'no-repeat');
      }
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let timer, disposed = false;
      const sessionRoot = panel.parentElement?.closest('[data-sidebar-right-session]');
      const watch = new MutationObserver(() => {
        if (!region.isConnected || !panel.isConnected || region.closest('[hidden]') || panel.closest('[hidden]') ||
            (!left && panel.getAttribute('data-sidebar-right-session') !== session) ||
            !frame.matches('[data-sidebar-drawer]') || (session && region.getAttribute(kind === 'chat' ?
              'data-conversation-session' : 'data-sidebar-right-session') !== session)) cancel();
      });
      for (const node of [frame, region, panel, sessionRoot]) if (node) {
        watch.observe(node, {attributeFilter:['hidden','data-sidebar-drawer','data-sidebar-right-session','data-conversation-session']});
      }
      function transition(node, key, ms, curve) {
        set(node, 'transition-property', ms ? key : 'none');
        if (!ms) return;
        set(node, 'transition-duration', ms + 'ms');
        set(node, 'transition-delay', '0s');
        set(node, 'transition-timing-function', curve);
      }
      for (const cell of cells) {
        transition(cell, 'transform', 0);
        set(cell, 'visibility', 'visible');
      }
      transition(mask, 'opacity', 0);
      if (!left) {
        set(mask, 'z-index', panel.matches('[data-sidebar-right-panel="fullscreen"]') ? '39' : '9');
        set(mask, 'pointer-events', 'none');
        if (cmd === 'closeRight') set(drawer, 'visibility', 'hidden');
      }
      function paint(p, final = false) {
        const {x, opacity} = position(left, opening, width, p);
        // Keep an identity translate at full drag so the right panel can
        // transition to its native 'none' without any extra displacement.
        const translate = x || (!final && cmd === 'openRight' && !reduced);
        for (const cell of cells) set(cell, 'transform', translate ? `translate3d(${x}px,0,0)` : 'none');
        set(mask, 'opacity', String(opacity));
      }
      // Pin both layers before the shell can change open/closed state.
      paint(origin);
      const motion = dragMotion(width, reduced, paint, settle,
        fn => requestAnimationFrame(fn), id => cancelAnimationFrame(id), origin);
      function handoff(next, owner) {
        if (disposed || !mask || frame !== owner || left !== next.endsWith('Left')) return 0;
        // The mask and panel share the same curve. Read once, only when a
        // second horizontal gesture actually takes over this moving panel.
        const opacity = Number(getComputedStyle(mask).opacity);
        const exposed = Math.min(1, Math.max(0, opacity / (left ? 1 : 0.6)));
        return next.startsWith('open') ? exposed : 1 - exposed;
      }
      function ended(e) {
        if (e.target === cells[0] && e.propertyName === 'transform' && !e.pseudoElement) dispose();
      }
      function dispose() {
        if (disposed) return;
        disposed = true;
        watch.disconnect();
        motion.stop();
        cells[0].removeEventListener('transitionend', ended);
        clearTimeout(timer);
        // The original mask lives ABOVE the right panel. Fade nothing across
        // it when returning the mask to its native stacking order.
        if (!left && mask) {
          transition(mask, 'opacity', 0);
          set(mask, 'opacity', '0');
          void mask.offsetWidth;
        }
        cold.restore();
        restore();
      }
      function settle({end, ms, curve}) {
        if (disposed) return;
        // The last frame already supplies the start value. No layout flush
        // or unanimated write of the final touch coordinate on release.
        // The host clears its opening flag on transitionend. An identity
        // transform needs only a bookkeeping transition after a full drag.
        if (!ms && end && cmd === 'openRight' && !reduced) { ms = 1; curve = 'linear'; }
        if (ms) cells[0].addEventListener('transitionend', ended);
        for (const cell of cells) transition(cell, 'transform', ms, curve);
        transition(mask, 'opacity', ms, curve);
        paint(end, true);
        clearTimeout(timer);
        timer = setTimeout(dispose, ms ? ms + 120 : 50);
      }
      function finish(commit, speed) {
        if (disposed) return;
        if (commit) cold.restore();
        timer = setTimeout(dispose, 600); // Also cover suspended frame callbacks.
        motion.finish(commit, speed);
      }
      return {width, move:motion.move, finish, dispose, handoff};
    }

    // HarmonyOS Back hides the keyboard but can leave the editable focused.
    // Programmatic button clicks don't move focus like a physical tap does.
    function dismissComposer(frame) {
      const input = frame.ownerDocument.activeElement;
      if (!input?.matches('[data-composer-seat] [data-composer-card] [data-composer-input]') ||
          input.closest('[data-sidebar-drawer]') !== frame ||
          input.closest('[data-rightbar-col],[data-conversation-variant="embedded"],[role="dialog"]')) return;
      input.blur();
    }

    function navigationFrame(target) {
      const frame = target?.closest?.('[data-sidebar-drawer]');
      if (!frame) return;
      if (target.closest('[data-sidebar-opener],[data-sidebar-toggle],[data-sidebar-mask],'+
          '[data-sidebar-right-expand],[data-sidebar-right-toggle]')) return frame;
      if (target.closest(LEFT + ' [data-sidebar-scrollport] [data-row-key^="session:"]') &&
          !target.closest('button,a,input,textarea,[contenteditable],[role="button"]')) return frame;
    }

    // Limit delayed focus restoration to one navigation. A fresh interaction
    // always wins, even if the user taps the editor during the animation.
    function navigationFocus(now, dismiss) {
      let frame, until;
      function reset() { frame = undefined; }
      function check() {
        if (!frame || now() >= until) return reset();
        dismiss(frame);
      }
      function navigate(owner) {
        frame = owner;
        until = now() + 360;
        check();
      }
      return {navigate, check, reset};
    }

    function bind(surface, locateTarget, performAction, createPreview, focus, fromTap, gate, getFrame, getOpener) {
      let start, view, sliding, release, clickGuard;
      let viewportWidth = surface.innerWidth;
      function resetContact() {
        start = undefined;
        clickGuard = undefined;
        view?.dispose?.();
        view = undefined;
        if (typeof release === 'function') release();
        release = undefined;
      }
      function stopSlide() {
        sliding?.dispose?.();
        sliding = undefined;
      }
      function cancel() {
        resetContact();
        stopSlide();
      }
      function begin(e, point, source, id) {
        resetContact();
        const el = e.target?.nodeType === 3 ? e.target.parentElement : e.target;
        gate.begin(getFrame(el));
        if (!point || e.defaultPrevented || point.clientX < 24 || point.clientX > surface.innerWidth - 24) return;
        const hit = locateTarget(el);
        if (hit && hit.kind !== 'right' && gate.blocks(hit.frame)) return;
        if (hit) start = {...hit, el, source, id, x:point.clientX, y:point.clientY, points:[{distance:0, time:e.timeStamp}]};
      }
      function current(first) {
        if (!first.region.isConnected) return false;
        const hit = locateTarget(first.el, first);
        return hit?.region === first.region && hit.kind === first.kind && hit.session === first.session;
      }
      function track(e, point, id, final) {
        if (!start) return;
        if (!point || id !== start.id || e.defaultPrevented) return resetContact();
        const dx = point.clientX - start.x, ax = Math.abs(dx), ay = Math.abs(point.clientY - start.y);
        if (!Number.isFinite(ax) || !Number.isFinite(ay)) return resetContact();
        const g = start;
        if (!g.cmd) {
          if (ay >= 12 && ay >= ax) return resetContact();
          if (ax < 12 || ax < ay * 1.6) {
            if (final) resetContact();
            return;
          }
          g.cmd = action(g.kind, dx);
          g.dir = Math.sign(dx);
          if (!g.cmd || !current(g)) return resetContact();
          g.origin = sliding?.handoff?.(g.cmd, g.frame) ?? 0;
          stopSlide();
          view = createPreview(g.cmd, g, cancel, g.origin);
          g.width = view.width;
        } else if (final && !current(g)) return cancel();
        if (e.cancelable) e.preventDefault();
        if (g.dir > 0) e.stopImmediatePropagation?.();
        sample(g, dx * g.dir, e.timeStamp);
        // Only this contact counts towards the flick and distance thresholds.
        if (!final) return view.move?.(Math.min(1, Math.max(0, g.origin + dx * g.dir / g.width)));
        start = undefined;
        // Some pointer-only engines still synthesize a click after a drag.
        // Never consume keyboard clicks, our own dispatch or a new contact.
        clickGuard = {origin:g.control || g.el, until:e.timeStamp + 350};
        const commit = completes(g);
        release = performAction(g.cmd, g, commit, () => focus.navigate(g.frame), gate);
        sliding = view;
        view = undefined;
        sliding?.finish?.(commit && release !== false, g.speed);
      }
      function touch(e, final) {
        if (start?.source !== 'touch') return;
        if (e.touches.length !== (final ? 0 : 1)) return resetContact();
        const p = final ? e.changedTouches[0] : e.touches[0];
        track(e, p, p?.identifier, final);
      }
      // A physical contact can generate both streams. Once touchstart arrives
      // it owns the sequence, including after the browser sends pointercancel.
      const handlers = {
        click(e) {
          // Include programmatic clicks from the host. A new physical press
          // already started a new sequence; keyboard activation needs no drag.
          const frame = getOpener(e.target);
          if (frame) {
            if (e.isTrusted && !e.detail) gate.reset();
            if (gate.blocks(frame)) {
              if (e.cancelable) e.preventDefault();
              e.stopImmediatePropagation();
              return;
            }
          }
          if (!e.isTrusted || !e.detail) return;
          if (clickGuard && e.timeStamp <= clickGuard.until && clickGuard.origin.contains(e.target)) {
            clickGuard = undefined;
            if (e.cancelable) e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
          const owner = fromTap?.(e.target);
          if (owner && !e.defaultPrevented) { stopSlide(); focus.navigate(owner); }
        },
        focusin(e) {
          if (e.target?.matches?.('[data-composer-input]')) queueMicrotask(focus.check);
        },
        compositionstart:focus.reset,
        pointerdown(e) {
          focus.reset();
          if (e.pointerType !== 'touch') gate.reset();
          if (e.pointerType !== 'touch' || !e.isPrimary) return resetContact();
          if (start?.source !== 'touch') begin(e, e, 'pointer', e.pointerId);
        },
        pointermove(e) { if (start?.source === 'pointer') track(e, e, e.pointerId, false); },
        pointerup(e) { if (start?.source === 'pointer') track(e, e, e.pointerId, true); },
        pointercancel() { if (start?.source === 'pointer') resetContact(); },
        touchstart(e) {
          focus.reset();
          if (e.touches.length !== 1) return resetContact();
          begin(e, e.touches[0], 'touch', e.touches[0].identifier);
        },
        touchmove:e => touch(e, false), touchend:e => touch(e, true), touchcancel:resetContact,
        contextmenu:cancel, blur:e => { if (e.target === surface) { focus.reset(); cancel(); } },
        pagehide() { gate.reset(); focus.reset(); cancel(); },
        resize() {
          // Hiding the keyboard changes height, not the released slide's width.
          if (start || viewportWidth !== surface.innerWidth) cancel();
          viewportWidth = surface.innerWidth;
        },
        keydown() { gate.reset(); focus.reset(); cancel(); }
      };
      for (const [name, fn] of Object.entries(handlers)) {
        surface.addEventListener(name, fn, {capture:true, passive:!/move$|end$|up$|^click$/.test(name)});
      }
      return () => {
        gate.reset();
        focus.reset();
        cancel();
        for (const [name, fn] of Object.entries(handlers)) surface.removeEventListener(name, fn, true);
      };
    }
    function SwipeBridge() {
      useEffect(() => {
        const {gate, disconnect} = installGate();
        const unbind = bind(window, locate, perform, preview,
          navigationFocus(() => performance.now(), dismissComposer), navigationFrame, gate, frameOf, openerFrame);
        return () => { disconnect(); unbind(); };
      }, []);
      return null;
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name:'shell.overlay', id:'dshm-swipe-close.v2.2.3'
        }, SwipeBridge));
      }
    };
  }
});
