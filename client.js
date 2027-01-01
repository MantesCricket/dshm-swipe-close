window.__ModuleLoader__.load({
  id: 'dshm-swipe-close',
  factory(require) {
    const {useEffect, useSyncExternalStore, createElement:h} = require('react');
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
      // Only measure horizontal overflow when locking the axis. Ordinary taps,
      // vertical scrolls and the subsequent release need no ancestor layout.
      if (!region || (modal && modal !== region) || (first && !first.width && scrollsHorizontally(el, region))) return;
      const control = el.closest('button,[role="button"],a[href],[aria-haspopup="menu"]');
      if (control && !(kind === 'left' && el.closest('[data-sidebar-scrollport]')) &&
          !(kind === 'chat' && control.matches('[data-disclosure-row]')) &&
          !(kind === 'right' && control.matches('button[data-sidebar-right-guide-entry],[data-files-entry] > div > button'))) return;
      return {kind, region, session, frame, control};
    }

    function press(root, selector, before, send) {
      const eligible = b => !b.disabled && !b.closest('[hidden],[inert]');
      const buttons = Array.from(root.querySelectorAll(selector)).filter(eligible);
      // The common, single-target case only needs a layout read immediately
      // before dispatch, not another one on the release path before animation.
      const button = send && buttons.length === 1 ? buttons[0] : buttons.find(b => b.getClientRects().length);
      if (!button) return false;
      function click() {
        before?.(true); // Distinguish a real click from native drawer adoption.
        button.click();
        return true;
      }
      if (!send) return click();
      return send(() => button.isConnected && root.contains(button) && button.matches(selector) &&
        eligible(button) && !!button.getClientRects().length && click());
    }

    // The shell can open the left drawer outside DOM propagation. Never toggle
    // an already-open drawer again, or let a canceled flick open it instead.
    function perform(cmd, {frame, region, session, kind}, commit, before, gate, send) {
      const leftOpen = () => !frame.hasAttribute('data-sidebar-collapsed');
      const dismiss = () => cmd === 'closeRight' ? gate.reconcile(frame) :
        press(frame, LEFT + ' button[data-sidebar-toggle]', cmd === 'closeLeft' ? before : undefined,
          cmd === 'closeLeft' ? send : undefined);
      if (cmd === 'closeLeft') return !commit || !leftOpen() || dismiss();
      if (cmd === 'openRight') return !commit || press(frame, 'button[data-sidebar-right-expand]', before, send);
      if (cmd === 'openLeft' && commit) {
        if (gate.blocks(frame)) return false;
        if (!leftOpen()) return press(frame, 'button[data-sidebar-opener]', before, click => send(() => {
          if (gate.blocks(frame)) return false;
          if (!leftOpen()) return click();
          before(); // The shell won the race while the first frame was painting.
          return true;
        }));
        before(); // The native swipe already opened it.
        return true;
      }

      const settle = closeSequence(dismiss, () => press(region, 'button[data-sidebar-right-toggle]', before, send));
      function reconcile() {
        if (!frame.isConnected || !region.isConnected || !frame.matches('[data-sidebar-drawer]') ||
            region.closest('[hidden]') || region.getAttribute(kind === 'chat' ? 'data-conversation-session' :
              'data-sidebar-right-session') !== session) { dispose(); return false; }
        // Waiting for the left drawer to clear is not the same as failing
        // to find a right close control. Never retry a failed user action.
        if (settle(leftOpen(), commit && cmd === 'closeRight' && region.matches(RIGHT)) === false) {
          dispose();
          return false;
        }
      }
      const observer = new MutationObserver(reconcile);
      observer.observe(frame, {attributeFilter:['data-sidebar-collapsed','data-sidebar-drawer']});
      const timer = window.setTimeout(dispose, 320);
      function dispose() { observer.disconnect(); window.clearTimeout(timer); }
      return reconcile() === false ? false : dispose;
    }

    function closeSequence(dismissLeft, closeRight) {
      let dismissed = false, closed = false;
      return (leftOpen, rightOpen) => {
        if (leftOpen) {
          if (!dismissed) dismissed = dismissLeft();
        } else if (!closed && rightOpen) {
          closed = closeRight();
          return closed;
        }
      };
    }

    function action(kind, dx) {
      if (kind === 'chat') return dx > 0 ? 'openLeft' : 'openRight';
      if (kind === 'left' && dx < 0) return 'closeLeft';
      if (kind === 'right' && dx > 0) return 'closeRight';
    }

    // Distance is measured in the intended direction, including on a return
    // stroke. A pause must age out an earlier flick, not preserve its speed.
    function sample(g, distance, time, final = false) {
      const points = g.points;
      const last = points[points.length - 1];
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
      // ArkWeb may repeat the last move coordinate at lift. A duplicate is
      // not evidence of braking. Never extend the window with more repeats.
      const delta = last ? distance - last.distance : 0;
      if (!final && Math.abs(delta) > 0.5) {
        g.tail = delta * g.speed > 0 && Math.abs(g.speed) >= 0.55 && time - last.time <= 50
          ? {distance, time, speed:g.speed} : undefined;
      }
      if (final && g.tail && time >= g.tail.time && time - g.tail.time <= 32 &&
          Math.abs(distance - g.tail.distance) <= 0.5 && Math.abs(delta) <= 0.5 &&
          Math.abs(g.speed) < Math.abs(g.tail.speed) && g.speed * g.tail.speed >= 0) {
        g.speed = g.tail.speed;
        g.corrected = true;
      }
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

    // Preserve the release velocity by moving the first control point in
    // time, not just in distance. Keep the long tail and stop at zero speed.
    function glide(width, from, commit, speed, reduced) {
      const end = Number(commit), remaining = Math.abs(end - from);
      if (reduced || !remaining) return {end, ms:0};
      const ms = Math.round(100 + 180 * Math.sqrt(remaining));
      const forward = commit ? speed : -speed;
      const slope = Math.max(0.45, Math.min(8, Math.min(5, forward) * ms / (width * remaining)));
      const y = Math.min(0.63, slope / 3);
      // Skip the stationary CSS sample, then compensate for the deceleration
      // already spent at that first visible sample, especially on short runs.
      const lead = forward > 0 ? Math.min(8, 0.07 * ms / Math.max(1, slope)) : 0;
      const boost = Math.min(0.32, Math.max(0, (slope - 1.5) * 0.08));
      const x1 = (1 - boost) * y / slope, x2 = 2 / 3 - 0.4 * boost;
      return {end, ms, lead, curve:`cubic-bezier(${x1},${y},${x2},1)`};
    }

    // Let the initial motion run before mounting content. Don't wait for
    // transitionend: the right panel uses that event to clear its opening flag.
    function switchDelay(ms, lead = 0) {
      const visible = ms - lead;
      return Math.max(0, Math.floor(Math.min(64, visible * 0.3, visible - 96)));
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
        settle(plan, drawn === undefined);
        return plan.ms > 0;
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

    // A page-local, bounded probe. Never retain an event, target, coordinate,
    // session identifier or absolute time in a result. Nothing runs when idle.
    function makeMetrics(clock) {
      const listeners = new Set(), now = () => clock.performance.now();
      let snapshot = {rows:[], remaining:8, deferred:true}, active, serial = 0;
      function update(rows, remaining, deferred = snapshot.deferred) {
        snapshot = {rows, remaining, deferred};
        for (const notify of listeners) notify();
      }
      function cancel() { active?.stop(); }
      function start(cmd) {
        active?.stop('partial');
        if (!snapshot.remaining) return;
        let frame, timer, last, lifted, activity = now();
        let number = 0;
        const intervals = [], row = {cmd, deferred:snapshot.deferred, frames:[]};
        function stop(outcome) {
          if (active !== probe) return;
          active = undefined;
          if (frame !== undefined) clock.cancelAnimationFrame(frame);
          clock.clearTimeout(timer);
          if (!outcome || lifted === undefined) return;
          if (outcome === 'partial') {
            row.partial = true;
            delete row.peak; delete row.peakFrame; delete row.peakEnd; delete row.early;
          }
          if (row.state >= row.sent) row.response = row.state - row.sent;
          const gaps = intervals.map(item => item.gap).sort((a,b) => a-b);
          const n = gaps.length;
          if (n) row.before = (gaps[(n-1) >> 1] + gaps[n >> 1]) / 2;
          intervals.length = 0;
          update([{...row, id:++serial}, ...snapshot.rows].slice(0,8), snapshot.remaining-1);
        }
        function tick() {
          if (active !== probe) return;
          frame = undefined;
          const time = now(), gap = time - last;
          if (lifted === undefined) {
            if (time - activity > 180) { last = undefined; return; }
            if (last !== undefined) intervals.push({start:last,gap});
            if (intervals.length > 32) intervals.shift();
          } else {
            const end = time - lifted;
            number++;
            if (row.frames.length < 96) row.frames.push(end);
            else row.truncated = true;
            if (number === 1) {
              row.first = row.early = end;
              if (last !== undefined) { row.across = gap; row.prior = lifted - last; }
            } else {
              if (last - lifted < 60) row.early = Math.max(row.early, gap);
              if (row.peak === undefined || gap > row.peak) {
                row.peak = gap;
                row.peakFrame = number;
                row.peakEnd = end;
              }
            }
            if (end >= 300) return stop('complete');
          }
          last = time;
          frame = clock.requestAnimationFrame(tick);
        }
        function wake() {
          if (active !== probe) return;
          activity = now();
          if (frame === undefined) frame = clock.requestAnimationFrame(tick);
        }
        const probe = {
          stop, wake,
          lift(at, commit, corrected) {
            if (active !== probe) return;
            lifted = at;
            row.commit = commit;
            row.corrected = !!corrected;
            while (intervals.length && at - intervals[0].start > 120) intervals.shift();
            wake();
            timer = clock.setTimeout(() => stop('partial'), 600);
          },
          armed(success) {
            if (active !== probe || lifted === undefined) return;
            row.ready = now() - lifted;
            if (!success) row.commit = false;
          },
          changed() {
            if (active === probe && row.commit && row.state === undefined) row.state = now() - lifted;
          },
          plan(wait) {
            if (active === probe) row.hold = wait;
          },
          interrupted() {
            if (active === probe && row.hold > 0) row.rushed = true;
          },
          pressed() {
            if (active === probe && row.commit && row.sent === undefined) row.sent = now() - lifted;
          },
          dispatch(run) {
            const at = now(), result = run();
            if (result && active === probe) row.call = now() - at;
            return result;
          }
        };
        active = probe;
        wake();
        return probe;
      }
      return {start, cancel, now, read:() => snapshot,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        switchMode() { cancel(); update(snapshot.rows, snapshot.remaining, !snapshot.deferred); },
        toggle() { cancel(); update(snapshot.rows, snapshot.remaining ? 0 : 8); },
        clear() { cancel(); update([], snapshot.remaining); }
      };
    }

    function preview(cmd, {frame, session, region, kind, probe}, cancel, origin = 0, onDone) {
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
      function noteState() {
        if (probe && (left ? !frame.hasAttribute('data-sidebar-collapsed') :
            panel.hasAttribute('data-sidebar-right-open')) === opening) probe.changed();
      }
      const watch = new MutationObserver(() => {
        if (!region.isConnected || !panel.isConnected || region.closest('[hidden]') || panel.closest('[hidden]') ||
            (!left && panel.getAttribute('data-sidebar-right-session') !== session) ||
            !frame.matches('[data-sidebar-drawer]') || (session && region.getAttribute(kind === 'chat' ?
              'data-conversation-session' : 'data-sidebar-right-session') !== session)) return cancel();
        noteState();
      });
      const watched = ['hidden','data-sidebar-drawer','data-sidebar-right-session','data-conversation-session'];
      if (probe) watched.push(left ? 'data-sidebar-collapsed' : 'data-sidebar-right-open');
      for (const node of [frame, region, panel, sessionRoot]) if (node) {
        watch.observe(node, {attributeFilter:watched});
      }
      function transition(node, key, ms, curve, lead = 0) {
        set(node, 'transition-property', ms ? key : 'none');
        if (!ms) return;
        set(node, 'transition-duration', ms + 'ms');
        set(node, 'transition-delay', -lead + 'ms');
        set(node, 'transition-timing-function', curve);
      }
      for (const cell of cells) {
        transition(cell, 'transform', 0);
        if (!reduced) set(cell, 'will-change', 'transform');
        set(cell, 'visibility', 'visible');
      }
      transition(mask, 'opacity', 0);
      // Custom themes may blur the whole conversation under the scrim.
      // Keep its original tint and restore the theme when the motion ends.
      set(mask, 'backdrop-filter', 'none');
      if (!reduced) set(mask, 'will-change', 'opacity');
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
          void getComputedStyle(mask).opacity;
        }
        cold.restore();
        restore();
        onDone?.(slide);
      }
      function settle({end, ms, curve, lead}, unpainted) {
        if (disposed) return;
        slide.hold = end ? switchDelay(ms, lead) : 0;
        // A contact shorter than a frame still needs a resolved start style.
        // Read only on that path, instead of holding the slide for two rAFs.
        if (unpainted && ms) void getComputedStyle(cells[0]).transform;
        // The host clears its opening flag on transitionend. An identity
        // transform needs only a bookkeeping transition after a full drag.
        if (!ms && end && cmd === 'openRight' && !reduced) { ms = 1; curve = 'linear'; }
        if (ms) cells[0].addEventListener('transitionend', ended);
        for (const cell of cells) transition(cell, 'transform', ms, curve, lead);
        transition(mask, 'opacity', ms, curve, lead);
        paint(end, true);
        probe?.armed(end === 1);
        noteState();
        clearTimeout(timer);
        timer = setTimeout(dispose, ms ? ms + 120 : 50);
      }
      function finish(commit, speed) {
        if (disposed) return;
        return motion.finish(commit, speed);
      }
      const slide = {width, move:motion.move, finish, dispose, handoff, reveal:cold.restore};
      return slide;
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

    function bind(surface, locateTarget, performAction, createPreview, focus, fromTap, gate, getFrame, getOpener, metrics) {
      let start, view, sliding, release, clickGuard, pending;
      let viewportWidth = surface.innerWidth;
      // Queue only a validated navigation, never a correction or a preview.
      // The task after rAF lets the compositor receive the slide before the
      // shell changes focus, mounts content and updates its column layout.
      function afterPaint(run, hold = 0) {
        let task;
        const deadline = hold && surface.performance.now() + hold;
        const frame = surface.requestAnimationFrame(() => {
          if (pending !== flush) return;
          // The frame may itself have been late. Only wait the unspent part.
          const wait = hold ? Math.max(0, deadline - surface.performance.now()) : 0;
          task = surface.setTimeout(flush, wait);
        });
        const fallback = surface.setTimeout(flush, 80);
        function clear() {
          if (pending !== flush) return false;
          pending = undefined;
          surface.cancelAnimationFrame(frame);
          surface.clearTimeout(task);
          surface.clearTimeout(fallback);
          return true;
        }
        function flush(reason) { if (clear()) run(reason); }
        flush.cancel = clear;
        pending = flush;
      }
      function resetContact() {
        start?.probe?.stop();
        start = undefined;
        clickGuard = undefined;
        view?.dispose?.();
        view = undefined;
        if (typeof release === 'function') release();
        release = undefined;
      }
      function stopSlide() {
        pending?.cancel();
        sliding?.dispose?.();
        sliding = undefined;
      }
      function slideDone(slide) {
        if (sliding === slide && !pending) sliding = undefined;
      }
      function cancel() {
        metrics?.cancel();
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
        return hit?.region === first.region && hit.frame === first.frame && hit.kind === first.kind && hit.session === first.session;
      }
      function releaseDrag(g, at) {
        const commit = completes(g), slide = view;
        g.probe?.lift(at, commit, g.corrected);
        sliding = slide;
        view = undefined;
        let launched = false, preparing = true;
        function send(dispatch) {
          const click = g.probe ? () => g.probe.dispatch(dispatch) : dispatch;
          // A late close reconciliation is already outside the lift task.
          if (!preparing || !commit || !slide?.finish) return click();
          launched = true;
          if (!slide.finish(true, g.speed)) return click();
          const hold = metrics?.read().deferred === false ? 0 : slide.hold || 0;
          g.probe?.plan(hold);
          afterPaint(reason => {
            if (sliding !== slide) return;
            if (reason === 'contact') g.probe?.interrupted();
            if (!current(g) || !click()) { cancel(); return; }
            slide.reveal?.();
          }, hold);
          return true;
        }
        release = performAction(g.cmd, g, commit, pressing => {
          focus.navigate(g.frame);
          if (pressing) g.probe?.pressed();
        }, gate, send);
        preparing = false;
        if (!launched) slide?.finish?.(commit && release !== false, g.speed);
        if (commit && !pending && release !== false) slide?.reveal?.();
      }
      function track(e, point, id, final) {
        if (!start) return;
        const at = final && metrics?.now();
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
          g.probe = metrics?.start(g.cmd);
          view = createPreview(g.cmd, g, cancel, g.origin, slideDone);
          g.width = view.width;
        } else if (final && !current(g)) return cancel();
        if (e.cancelable) e.preventDefault();
        if (g.dir > 0) e.stopImmediatePropagation?.();
        sample(g, dx * g.dir, e.timeStamp, final);
        // Only this contact counts towards the flick and distance thresholds.
        if (!final) {
          g.probe?.wake();
          return view.move?.(Math.min(1, Math.max(0, g.origin + dx * g.dir / g.width)));
        }
        start = undefined;
        // Some pointer-only engines still synthesize a click after a drag.
        // Never consume keyboard clicks, our own dispatch or a new contact.
        clickGuard = {origin:g.control || g.el, until:e.timeStamp + 350};
        releaseDrag(g, at);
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
          // A fresh contact must see the committed owner, even inside one frame.
          pending?.('contact');
          focus.reset();
          if (e.pointerType !== 'touch') gate.reset();
          if (e.pointerType !== 'touch' || !e.isPrimary) return resetContact();
          if (start?.source !== 'touch') begin(e, e, 'pointer', e.pointerId);
        },
        pointermove(e) { if (start?.source === 'pointer') track(e, e, e.pointerId, false); },
        pointerup(e) { if (start?.source === 'pointer') track(e, e, e.pointerId, true); },
        pointercancel() { if (start?.source === 'pointer') resetContact(); },
        touchstart(e) {
          pending?.('contact');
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
    function SwipeBridge({metrics}) {
      useEffect(() => {
        const {gate, disconnect} = installGate();
        const unbind = bind(window, locate, perform, preview,
          navigationFocus(() => performance.now(), dismissComposer), navigationFrame, gate, frameOf, openerFrame, metrics);
        return () => { disconnect(); unbind(); };
      }, [metrics]);
      return null;
    }

    const words = {
      zh:{
        title:'侧栏滑动性能', recording:'检测中 · 剩余次数', paused:'检测已暂停', pause:'暂停检测', resume:'再测 8 次', clear:'清空记录',
        intro:'每轮 8 次，测完自动暂停。切换模式不重置次数。最近 8 条仅存内存，不上传；刷新后清空并恢复实验模式。',
        deferred:'实验 · 延后切换', baseline:'对照 · 原时序', useBase:'改用原时序', useDelay:'改用延后切换',
        modeInfo:'实验模式先滑动，再触发开关，计划等待最多 64 毫秒。原时序沿用 2.2.5。暂停检测不影响模式，切换模式也不会自动续测。',
        hold:'计划等待', rushed:'新触摸接手', direct:'未额外等待',
        empty:'回到聊天，左右滑动打开和收起侧栏，每次间隔约半秒，再来这里查看。',
        emptyPaused:'点「再测 8 次」开始检测，然后回到聊天滑动侧栏。', partial:'采样提前结束',
        hint:'单位：毫秒。对比同一动作的「起步最长」和「松手后最长」。回调间隔不等于屏幕实际掉帧。',
        early:'起步最长', sent:'点击时刻', response:'点击至确认', prior:'松手前等待', peakAt:'峰值帧', timeline:'回调时间线',
        beforeClick:'点击前', duringClick:'跨点击', afterClick:'点击后', beforeState:'确认前', duringState:'跨确认', afterState:'确认后', noClick:'未发点击',
        timing:'以松手处理开始为 0。起步最长包括首帧等待和前 60 毫秒内开始的完整回调间隔，可能跨过点击。计划等待从动画设置后算起，短动画或新触摸可能缩短等待。点击时刻指插件实际触发按钮的时间；原生已切换时不再点击。峰值帧为松手后最长间隔的结束帧。时间线按回调序号列出相对时刻，最多 96 个。',
        before:'松手前中位', across:'跨松手间隔', peak:'松手后最长', first:'首帧等待', ready:'动画准备', call:'开关调用', state:'状态响应',
        more:'计时说明', details:'松手前取最近 120 毫秒内完整帧回调间隔的中位数。跨松手间隔是松手前后两个回调之差，之后取约 300 毫秒内最长间隔，提前结束时不显示最长值。首帧等待、动画准备和状态响应从松手处理开始计时，分别到首次帧回调、动画设置完成和首次确认目标状态（可能松手前已切换）。开关调用只计同步操作，含按钮复核和焦点处理。— 表示未采到或不适用。',
        openLeft:'打开左栏',closeLeft:'收起左栏',openRight:'打开右栏',closeRight:'收起右栏', bounce:'回弹', unknown:'未确认切换', corrected:'已校正重复坐标', latest:'最近一次'
      },
      en:{
        title:'Sidebar performance',recording:'Recording · remaining',paused:'Recording paused',pause:'Pause',resume:'Record 8 more',clear:'Clear results',
        intro:'Stops after 8 swipes. Switching keeps the count. Only the latest 8 are held in memory. Reload clears them and restores the experiment. No uploads.',
        deferred:'Test · Deferred', baseline:'Control · Original', useBase:'Use original', useDelay:'Use deferred',
        modeInfo:'Deferred starts motion before the toggle, targeting up to 64 ms. Original uses 2.2.5 timing. Switching modes does not resume recording or vice versa.',
        hold:'Planned wait', rushed:'New touch', direct:'No added wait',
        empty:'In chat, swipe to open and close either sidebar about half a second apart, then return here.',
        emptyPaused:'Select “Record 8 more” before swiping in chat.', partial:'Sample cut short',
        hint:'Times in ms. Compare early and post-release peaks for the same action. Callback gaps do not prove dropped frames.',
        early:'Early peak', sent:'Click time', response:'Click to state', prior:'Before lift', peakAt:'Peak frame', timeline:'Callback timeline',
        beforeClick:'Before click', duringClick:'Spans click', afterClick:'After click', beforeState:'Before confirmation', duringState:'Spans confirmation', afterState:'After confirmation', noClick:'No click sent',
        timing:'Zero is the start of release handling. Early peak includes the first wait and full intervals starting in the first 60 ms, even across a click. Planned wait starts after setup; short transitions or new touches can shorten it. Click time marks the plugin click, skipped if the shell already switched. Peak frame ends the longest post-release interval. The timeline shows up to 96 numbered callback times relative to zero.',
        before:'Median before',across:'Across lift',peak:'Peak after',first:'First callback',ready:'Motion setup',call:'Toggle call',state:'State change',
        more:'About these times',details:'Median uses full callback intervals in the preceding 120 ms. Across lift spans the last callback before and first after release. Peak covers the next ~300 ms and is omitted for partial samples. First callback, motion setup and first confirmation of the target state are timed from release handling. The state may already have changed. Toggle call includes synchronous validation and focus handling. — means unavailable or not applicable.',
        openLeft:'Open left',closeLeft:'Close left',openRight:'Open right',closeRight:'Close right',bounce:'Returned',unknown:'Unconfirmed',corrected:'Duplicate corrected',latest:'Latest'
      }
    };
    function peakLabel(r, t) {
      if (r.peakFrame === undefined) return '';
      const end = r.peakEnd, start = end - r.peak;
      const parts = [t('peakAt')+' #'+r.peakFrame, start.toFixed(1)+'–'+end.toFixed(1)+' ms'];
      for (const [at,key] of [[r.sent,'Click'],[r.state,'State']]) {
        if (Number.isFinite(at)) parts.push(t((at < start ? 'after' : at > end ? 'before' : 'during') + key));
      }
      return parts.join(' · ');
    }
    function PerformanceSection({metrics,t}) {
      const {rows,remaining,deferred} = useSyncExternalStore(metrics.subscribe, metrics.read);
      const value = n => Number.isFinite(n) ? n.toFixed(1) : '—';
      const secondary = {fontSize:13,lineHeight:'20px',color:'var(--dsw-alias-label-secondary)'};
      const line = {display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'};
      const card = {padding:'12px 14px',border:'1px solid var(--dsw-alias-settings-card-stroke)',
        borderRadius:14,background:'var(--dsw-alias-settings-card-fill)'};
      const button = {font:'inherit',color:'inherit',background:'transparent',minHeight:42,padding:'6px 12px',
        border:'1px solid var(--dsw-alias-border-l3)',borderRadius:10,cursor:'pointer'};
      return h('section',{style:{color:'var(--dsw-alias-label-primary)',fontSize:14,padding:'8px 0 24px',
        display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:12,overflowWrap:'anywhere'}},
        h('h2',{style:{margin:0,fontSize:18,fontWeight:500,lineHeight:'28px'}},t('title')),
        h('div',{style:{...card,display:'grid',gap:8}},
          h('div',{style:{...line,justifyContent:'space-between'}},
            h('strong',{role:'status'},t(deferred?'deferred':'baseline')),
            h('button',{type:'button',style:button,onClick:metrics.switchMode},t(deferred?'useBase':'useDelay'))),
          h('div',{style:secondary},t('modeInfo')),
          h('strong',{role:'status'},remaining ? t('recording')+' '+remaining : t('paused')),
          h('div',{style:secondary},t('intro')),
          h('div',{style:line},h('button',{type:'button',style:button,onClick:metrics.toggle},t(remaining?'pause':'resume')),
            h('button',{type:'button',disabled:!rows.length,style:{...button,opacity:rows.length?1:0.5},onClick:metrics.clear},t('clear')))),
        h('div',{style:secondary},t(rows.length?'hint':remaining?'empty':'emptyPaused')),
        h('details',null,h('summary',{style:{cursor:'pointer',lineHeight:'38px'}},t('more')),
          h('p',{style:secondary},t('timing')),h('p',{style:secondary},t('details'))),
        rows.map((r,i)=>h('article',{key:r.id,style:card},
          h('div',{style:line},h('strong',null,t(r.cmd)),
            h('span',{style:secondary},i?'#'+r.id:t('latest')),
            h('span',{style:secondary},t(r.deferred?'deferred':'baseline')),
            !r.commit?h('span',null,t('bounce')):r.state===undefined?h('span',null,t('unknown')):null,
            r.commit && r.sent===undefined?h('span',{style:secondary},t('noClick')):null,
            r.deferred && r.sent!==undefined && (r.rushed || !r.hold)?h('span',{style:secondary},t(r.rushed?'rushed':'direct')):null,
            r.partial?h('span',{style:secondary},t('partial')):null,
            r.corrected?h('span',{style:secondary},t('corrected')):null),
          h('dl',{style:{margin:'10px 0 0',display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(82px,100%),1fr))',gap:'8px 6px'}},
            ['before','across','peak','first','early','ready','sent','state','response'].map(k=>h('div',{key:k},
              h('dt',{style:secondary},t(k)),h('dd',{style:{margin:0,fontSize:16,fontVariantNumeric:'tabular-nums'}},
                value(r[k]))))),
          r.peakFrame ? h('div',{style:{marginTop:10,lineHeight:'21px'}},peakLabel(r,t)) : null,
          h('details',{style:secondary},h('summary',{style:{cursor:'pointer',lineHeight:'38px'}},t('timeline')),
            h('div',null,t('prior')+' '+value(r.prior)+' ms · '+t('call')+' '+value(r.call)+' ms · '+t('hold')+' '+value(r.hold)+' ms'),
            h('div',{style:{fontVariantNumeric:'tabular-nums'}},r.frames.map((v,j)=>'#'+(j+1)+'\u00a0'+value(v)).join(' · '),r.truncated?' …':''))))
      );
    }
    return {
      inject: ['slots','locale'],
      apply(ctx) {
        const metrics = makeMetrics(window), ns = 'dshmSwipeMotion';
        ctx.effect(() => ctx.locale.register(ns, words));
        const t = ctx.locale.bind(ns);
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name:'shell.overlay', id:'dshm-swipe-close.v2.2.6'
        }, () => h(SwipeBridge,{metrics})));
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name:'settings.section', id:'dshm-swipe-close', order:59, locale:ns, label:() => t('title')
        }, () => h(PerformanceSection,{metrics,t})));
      }
    };
  }
});
