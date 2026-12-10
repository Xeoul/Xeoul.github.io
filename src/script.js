// THEME TOGGLE
// Which icon shows (sun/moon) is handled entirely by CSS off [data-theme]
// or prefers-color-scheme - this only needs to flip the explicit override
// and persist it. theme-init.js (loaded in <head>, before styles.css)
// already applied any saved preference before this script even runs.
const themeToggle = document.querySelector('.theme-toggle');
if (themeToggle) {
    themeToggle.addEventListener('click', () => {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const current = document.documentElement.getAttribute('data-theme') || (prefersDark ? 'dark' : 'light');
        const next = current === 'dark' ? 'light' : 'dark';

        document.documentElement.setAttribute('data-theme', next);
        syncThemeToggle();

        try {
            localStorage.setItem('theme', next);
        } catch (e) {
            // Storage can throw in private-browsing/locked-down contexts -
            // the toggle still works for the rest of this page view.
        }
    });
}

// With no saved choice the page follows the system theme, so the button
// has to say which way it would switch whenever that changes too.
function syncThemeToggle() {
    if (!themeToggle) return;
    const theme = document.documentElement.getAttribute('data-theme')
        || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    themeToggle.setAttribute('aria-pressed', String(theme === 'dark'));
    themeToggle.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncThemeToggle);

// COPY EMAIL
// Contact's Copy button puts the address on the clipboard and reads
// "Copied" for a moment (announced via its live region). Where the
// Clipboard API is missing, or the copy is rejected (e.g. no
// user-activation in some embedded contexts), it opens the mail client
// instead, like the Send email link next to it.
const emailCard = document.getElementById('email-card');
if (emailCard) {
    let copiedTimeout;
    const copiedText = emailCard.querySelector('.copied-text');
    emailCard.addEventListener('click', () => {
        const email = emailCard.getAttribute('data-email');
        const fallback = () => { window.location.href = `mailto:${email}`; };
        if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback();
        navigator.clipboard.writeText(email).then(() => {
            emailCard.classList.add('copied');
            copiedText.textContent = 'Copied';
            clearTimeout(copiedTimeout);
            copiedTimeout = setTimeout(() => {
                emailCard.classList.remove('copied');
                copiedText.textContent = '';
            }, 1800);
        }, fallback);
    });
}

// SINGLE-VIEW PANEL SWITCHING
// The whole site is one fixed-height screen - nav links (and the hero's
// own CTAs) swap which <section class="panel"> is visible instead of
// scrolling to it. Panels slide the whole screen left/right based on
// their order in the nav (forward through Home/About/Projects/Contact
// goes one way, back the other). The URL hash still tracks the active
// panel so links are shareable and back/forward work.
const panels = [...document.querySelectorAll('.panel')];
const navLinks = document.querySelectorAll('.nav-link');
const validPanelIds = new Set(panels.map(p => p.id));
const TRANSITION_CLASSES = ['enter-from-right', 'enter-from-left', 'exit-to-left', 'exit-to-right'];
let pendingFrame = null;

function panelIndex(id) {
    return panels.findIndex(p => p.id === id);
}

// ON SCROLL
// In a panel taller than the screen, the blocks that start below the
// fold are held back (.below-fold, see ON SCROLL in styles.css) and rise
// in as they're scrolled to; several arriving together come in one after
// another. A case study's sections do the same.
const scrollReveal = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries, observer) => {
        let order = 0;
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const el = entry.target;
            observer.unobserve(el);
            el.style.transitionDelay = `${order++ * 90}ms`;
            el.classList.remove('below-fold');
            setTimeout(() => { el.style.transitionDelay = ''; }, 1200);
        });
    })
    : null;

// Top of el within the scrolling box, ignoring transforms (a panel is
// mid-slide when this runs).
function offsetWithin(el, box) {
    let top = 0;
    for (let node = el; node && node !== box; node = node.offsetParent) top += node.offsetTop;
    return top;
}

function holdBelowFold(box, items) {
    if (!scrollReveal) return;
    const fold = box.scrollTop + box.clientHeight - 40;
    items.forEach(el => {
        scrollReveal.unobserve(el);
        el.style.transitionDelay = '';
        const below = !el.classList.contains('init-pending') && offsetWithin(el, box) > fold;
        el.classList.toggle('below-fold', below);
        if (below) scrollReveal.observe(el);
    });
}

// POLICY TRY-IT (the Aegis case study)
// The six rules in Aegis's policies/aegis.cedar, in the same order and
// with the same reasons, and the role attributes from its
// policies/attributes.json. As in Aegis, a matching rule always wins
// over the baseline permit; a missing MFA sign-in asks for a step-up
// and a missing approval waits for an approver, rather than denying.
const policyTry = document.querySelector('.policy-try');
if (policyTry) {
    const ROLES = {
        intern: [1, false, false],
        contractor: [2, false, false],
        analyst: [2, false, false],
        engineer: [3, false, false],
        manager: [3, false, false],
        auditor: [3, false, true],
        'senior engineer': [4, false, false],
        sre: [4, true, false],
        'security engineer': [4, true, true],
        admin: [4, true, true],
    };
    const DEFAULT_ROLE = [1, false, false];
    const LEVELS = ['public', 'internal', 'confidential', 'restricted'];
    const MAX_HOURS = [72, 24, 8, 2];
    const RULES = [
        ['clearance', "The requester's role is not cleared for this resource's sensitivity level.",
            r => r.clearance < r.level,
            r => `Role '${r.role}' is cleared up to ${LEVELS[r.clearance - 1]}; '${r.resource}' is ${LEVELS[r.level - 1]}.`],
        ['privileged-actions', 'delete and admin are privileged actions and require a privileged role.',
            r => r.privilegedAction && !r.privileged,
            r => `Role '${r.role}' may not perform '${r.action}'.`],
        ['department-boundary', 'Confidential and restricted resources are limited to their owning department.',
            r => r.level >= 3 && r.owner && r.owner !== r.department && !r.crossDepartment,
            r => `'${r.resource}' belongs to ${r.owner}; requester is in ${r.department}.`],
        ['justification-required', 'Restricted resources require a business justification.',
            r => r.level >= 4 && !r.reason],
        ['mfa-required', 'Restricted resources and break-glass need a recent multi-factor sign-in (step-up).',
            r => r.level >= 4 && !r.mfa],
        ['approval-required', 'Restricted resources and privileged actions need a second person to approve.',
            r => (r.level >= 4 || r.privilegedAction) && !r.approved],
    ];
    const field = id => policyTry.querySelector(`#policy-${id}`);
    const verdict = policyTry.querySelector('.policy-verdict');
    const summary = policyTry.querySelector('.policy-summary');
    const reasons = policyTry.querySelector('.policy-reasons');
    const result = policyTry.querySelector('.policy-result');
    const context = policyTry.querySelector('.policy-context');

    function decide() {
        const person = field('person').selectedOptions[0];
        const resource = field('resource').selectedOptions[0];
        const [clearance, privileged, crossDepartment] = ROLES[person.dataset.role] || DEFAULT_ROLE;
        const level = LEVELS.indexOf(resource.dataset.level) + 1;
        const r = {
            role: person.dataset.role, department: person.dataset.department, clearance, privileged, crossDepartment,
            resource: resource.value, owner: resource.dataset.owner, level,
            action: field('action').value, privilegedAction: ['delete', 'admin'].includes(field('action').value),
            reason: field('reason').checked, mfa: field('mfa').checked, approved: field('approved').checked,
        };
        const fired = RULES.filter(([, , when]) => when(r));
        const ids = fired.map(([id]) => id);
        const blocking = fired.filter(([id]) => id !== 'mfa-required' && id !== 'approval-required');
        const hours = MAX_HOURS[level - 1];
        let outcome, text, shown;
        if (blocking.length) {
            outcome = 'deny';
            text = 'Denied. Every rule that blocked it:';
            shown = blocking;
        } else if (ids.includes('mfa-required')) {
            outcome = 'hold';
            text = ids.includes('approval-required')
                ? 'Step up first: sign in again with MFA, then a second person approves.'
                : 'Step up first: sign in again with MFA, then it goes through.';
            shown = fired.filter(([id]) => id === 'mfa-required');
        } else if (ids.includes('approval-required')) {
            outcome = 'hold';
            text = `Allowed once a second person approves, for up to ${hours} hours.`;
            shown = fired;
        } else {
            outcome = 'allow';
            text = `Allowed for up to ${hours} hours, then taken away again automatically.`;
            shown = [];
        }
        result.dataset.outcome = outcome;
        const roleName = r.role.replace(/\b(sre|it)\b/g, w => w.toUpperCase());
        context.textContent = `${person.value} is ${/^([aeiou]|sre|it)/.test(r.role) ? 'an' : 'a'} ${roleName} in ${r.department}; ${r.resource} is ${LEVELS[level - 1]}${r.owner ? ` and belongs to ${r.owner}` : ' and shared company-wide'}.`;
        verdict.textContent = { deny: 'Denied', hold: ids.includes('mfa-required') ? 'Step-up' : 'Needs approval', allow: 'Allowed' }[outcome];
        summary.textContent = text;
        reasons.replaceChildren(...shown.map(([id, why, , detail]) => {
            const item = document.createElement('li');
            const code = document.createElement('code');
            code.textContent = id;
            item.append(code, ` ${why}${detail ? ` ${detail(r)}` : ''}`);
            return item;
        }));
    }

    policyTry.addEventListener('change', decide);
    decide();
    policyTry.hidden = false;
}

const caseScroll = document.querySelector('.case-scroll');
if (caseScroll) holdBelowFold(caseScroll, caseScroll.querySelectorAll('.case-section, .case-pager'));

// Tab title per panel, so history entries and the tab itself say
// where you are. Home keeps the page's original <title>.
const PANEL_TITLES = {
    home: document.title,
    about: 'About - Vincent Lam',
    projects: 'Projects - Vincent Lam',
    contact: 'Contact - Vincent Lam',
};

function focusPanelHeading(panel) {
    const heading = panel.querySelector('.hero-title, .section-title');
    if (heading) heading.focus({ preventScroll: true });
}

function showPanel(id, updateHash = true, animate = true) {
    if (!validPanelIds.has(id)) return;

    const current = panels.find(p => p.classList.contains('active'));
    const next = panels.find(p => p.id === id);
    if (!next) return;

    if (next !== current) {
        if (pendingFrame !== null) {
            cancelAnimationFrame(pendingFrame);
            pendingFrame = null;
        }

        if (current) {
            if (animate) {
                const forward = panelIndex(id) > panelIndex(current.id);
                const exitClass = forward ? 'exit-to-left' : 'exit-to-right';

                // Only touch the two panels actually involved. A blanket
                // cleanup across every panel would also strip the exit
                // class off a *different* panel that's still mid-flight
                // from an earlier, interrupted navigation (e.g. rapidly
                // clicking Home -> About -> Projects: Home is uninvolved
                // in the second hop) - stripping its class mid-transition
                // snaps it straight to the default resting transform
                // instead of letting it finish leaving the side it was
                // already headed for. That default was invisible under
                // the old opacity-driven design (still opacity: 0
                // either way); with panels always opaque now it would
                // show up as a visible jump to the wrong edge. Leaving
                // an uninvolved panel's classes alone lets it settle
                // wherever its own transition was already headed - a
                // harmless, still fully off-screen rest position - and
                // it gets cleaned up normally the next time it's reused.
                next.classList.remove(...TRANSITION_CLASSES);

                // `next` needs an off-screen starting position painted
                // before its transition can run (see below), which takes
                // an extra frame - `current` doesn't have that
                // requirement, so removing its 'active'/adding its exit
                // class here, synchronously, would start it moving a
                // couple of frames before `next` does. That was
                // invisible with the old, subtle nudge, but now that the
                // push spans the full width it read as the two edges
                // losing sync rather than moving as one seam. Deferring
                // both panels' class changes into the same callback
                // below starts them on the exact same frame instead.
                const entryClass = forward ? 'enter-from-right' : 'enter-from-left';
                next.classList.add(entryClass, 'no-transition');
                void next.offsetWidth; // commit the off-screen starting position instantly
                next.classList.remove('no-transition');
                // One requestAnimationFrame only schedules a callback that
                // still runs *before* that frame's paint, so swapping
                // classes there would collapse the off-screen state and
                // the final state into a single paint. The nested rAF
                // waits for the frame *after* the one that painted it.
                pendingFrame = requestAnimationFrame(() => {
                    pendingFrame = requestAnimationFrame(() => {
                        current.classList.remove('active', ...TRANSITION_CLASSES);
                        current.classList.add(exitClass);
                        next.classList.remove(entryClass);
                        holdBelowFold(next, next.querySelectorAll('.reveal'));
                        next.classList.add('active');
                        pendingFrame = null;
                    });
                });
            } else {
                // Instant path (e.g. loading straight into a non-Home
                // hash, before the user has navigated at all) - both
                // panels' transform is unconditional like above, so
                // swap classes with transitions suppressed rather than
                // letting the push-slide play out on page load.
                current.classList.remove(...TRANSITION_CLASSES);
                next.classList.remove(...TRANSITION_CLASSES);
                current.classList.add('no-transition');
                next.classList.add('no-transition');
                void next.offsetWidth;
                current.classList.remove('active');
                holdBelowFold(next, next.querySelectorAll('.reveal'));
                next.classList.add('active');
                void next.offsetWidth;
                current.classList.remove('no-transition');
                next.classList.remove('no-transition');
            }
        } else {
            next.classList.remove(...TRANSITION_CLASSES);
            holdBelowFold(next, next.querySelectorAll('.reveal'));
            next.classList.add('active');
        }
    }

    // Runs even when next === current (e.g. the very first showPanel()
    // call, where Home is already marked active in the markup) so the
    // nav links and indicator still sync to match on initial load.
    navLinks.forEach(link => {
        const targetId = link.getAttribute('href').replace('#', '');
        link.classList.toggle('active', targetId === id);
        // Only the real nav entries claim to be "the current page" to
        // screen readers - not the logo or the hero's CTA buttons.
        if (link.closest('.in-menu, .tab-bar')) {
            if (targetId === id) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        }
    });
    moveNavIndicatorToActive(!animate);

    // Off-screen panels are only slid aside, not removed, so without
    // this Tab would walk into links you can't see and screen readers
    // would read all four panels as one page.
    panels.forEach(panel => { panel.inert = panel !== next; });

    if (PANEL_TITLES[id]) document.title = PANEL_TITLES[id];
    if (id === 'projects') warmProjectPreviews();

    // After a real navigation (not the initial load), move focus to the
    // new panel's heading, so keyboard and screen-reader users land at
    // its start - and hear which panel they're on - rather than being
    // left on a link in the panel that just slid away.
    if (animate && next !== current) focusPanelHeading(next);

    if (updateHash && window.location.hash !== `#${id}`) {
        history.pushState(null, '', `#${id}`);
    }
}

// The project screenshots are lazy-loaded, so the ones further down the
// catalog were only fetched as they scrolled into view. Once Projects is
// shown they're fetched and decoded in the background instead, after
// the panel has finished sliding in.
let projectPreviewsWarmed = false;
function warmProjectPreviews() {
    if (projectPreviewsWarmed) return;
    projectPreviewsWarmed = true;
    const whenIdle = window.requestIdleCallback || ((fn) => setTimeout(fn, 700));
    whenIdle(() => {
        document.querySelectorAll('.project-preview').forEach(img => {
            img.loading = 'eager';
            if (img.decode) img.decode().catch(() => {});
        });
    }, { timeout: 1500 });
}

// SLIDING NAV INDICATOR (desktop only - .in-menu is hidden below 900px)
// A pill that tracks the active link and glides to whichever link is
// hovered, snapping back to the active one on mouseleave. Reads real
// layout (offsetLeft/offsetWidth) instead of hardcoding per-link
// positions, so it stays correct regardless of label length or font.
const navIndicator = document.querySelector('.nav-indicator');
const inMenu = document.querySelector('.in-menu');
const inMenuLinks = inMenu ? [...inMenu.querySelectorAll('a')] : [];

function moveNavIndicator(link, instant = false) {
    if (!navIndicator || !link) return;
    if (instant) navIndicator.classList.add('no-transition');
    navIndicator.style.width = `${link.offsetWidth}px`;
    navIndicator.style.transform = `translateX(${link.offsetLeft}px)`;
    if (instant) {
        void navIndicator.offsetWidth; // commit instantly before re-enabling the transition
        navIndicator.classList.remove('no-transition');
    }
}

function moveNavIndicatorToActive(instant = false) {
    const active = inMenuLinks.find(link => link.classList.contains('active'));
    if (active) moveNavIndicator(active, instant);
}

inMenuLinks.forEach(link => {
    link.addEventListener('mouseenter', () => moveNavIndicator(link));
});

if (inMenu) {
    inMenu.addEventListener('mouseleave', () => moveNavIndicatorToActive());
}

// The indicator's pixel position only makes sense while .in-menu is
// actually laid out (≥900px) - it's recomputed on resize (see RESIZING
// below) to stay correct across that breakpoint and any label-width reflow.

navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
        const targetId = link.getAttribute('href').replace('#', '');
        // Links to a panel that isn't on this page (404.html's nav
        // points back at /#about etc.) are left to navigate normally.
        if (!validPanelIds.has(targetId)) return;
        e.preventDefault();
        showPanel(targetId);
    });
});

// Moves one panel forward (+1) or back (-1) from the active one, if
// there is one that way - shared by swipe and the arrow keys below.
function stepPanel(delta) {
    const current = panels.find(p => p.classList.contains('active'));
    if (!current) return;
    const target = panels[panelIndex(current.id) + delta];
    if (target) showPanel(target.id);
}

// KEYBOARD NAVIGATION
// Left/right arrows page through the panels in the same direction the
// slide moves, and 1-4 jump straight to one - the keyboard equivalent
// of swiping or the tab bar. Ignored while typing in a field or with a
// modifier held, so browser/OS shortcuts (e.g. Alt+Left for back) and
// any future form input keep their normal behaviour.
// True while the command menu (or any other modal) is up, so keys meant
// for it don't also page the panels behind it.
function modalOpen() {
    return document.querySelector('dialog[open]') !== null;
}

document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || modalOpen()) return;
    const target = e.target;
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;

    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPanel(e.key === 'ArrowRight' ? 1 : -1);
    } else if (/^[1-9]$/.test(e.key)) {
        const panel = panels[Number(e.key) - 1];
        if (!panel) return;
        e.preventDefault();
        if (!panel.classList.contains('active')) showPanel(panel.id);
    }
});

window.addEventListener('popstate', () => showFromHash(true));

// The view only ever shows one panel, positioned by transform, so it
// should never be scrolled. Following a #panel link the site doesn't
// handle itself (e.g. editing the address bar) makes the browser scroll
// that off-screen panel into view, shifting every panel sideways -
// styles.css prevents that with overflow: clip; this undoes it in
// browsers without clip support.
const viewEl = document.querySelector('.view');
if (viewEl) {
    viewEl.addEventListener('scroll', () => {
        if (viewEl.scrollLeft || viewEl.scrollTop) viewEl.scrollTo(0, 0);
    });
}

// SWIPE BETWEEN PANELS (touch only)
// Complements the tab bar with the gesture that matches the slide
// transition itself - swipe left to go forward a panel, right to go
// back, same as paging through a deck. Only reacts to a swipe that's
// clearly more horizontal than vertical, so a normal vertical scroll
// inside an overflowing panel is left alone.
if (viewEl) {
    let touchStartX = 0;
    let touchStartY = 0;

    viewEl.addEventListener('touchstart', (e) => {
        touchStartX = e.changedTouches[0].clientX;
        touchStartY = e.changedTouches[0].clientY;
    }, { passive: true });

    viewEl.addEventListener('touchend', (e) => {
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        const SWIPE_THRESHOLD = 60;

        if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) < Math.abs(dy) * 1.5) return;

        stepPanel(dx < 0 ? 1 : -1);
    }, { passive: true });
}

// SKIP LINK
// Jumps keyboard users past the header straight to the visible panel's
// heading. Without the script it's a plain #main anchor, which also works.
const skipLink = document.querySelector('.skip-link');
if (skipLink) {
    skipLink.addEventListener('click', (e) => {
        const active = panels.find(p => p.classList.contains('active'));
        if (!active) return;
        e.preventDefault();
        focusPanelHeading(active);
    });
}

// TOAST
// A brief confirmation at the bottom of the screen, announced to screen
// readers through its role="status" live region.
const toastEl = document.querySelector('.toast');
let toastTimeout;

function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('visible');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toastEl.classList.remove('visible'), 2200);
}

// AMBIENT WAVE
// Draws the thin wave of lit dots in each panel's background (see
// AMBIENT DRIFT in styles.css) onto a canvas over the dim dot grid.
// Every dot in the grid near the wave is drawn at a brightness that
// falls off smoothly with its distance from the wave's centre line, so
// dots fade in and out as the wave passes instead of snapping on/off.
// Redrawn every frame so the wave can travel sideways while slowly
// morphing between shapes.
// A single sine reads as a perfect, mechanical sin/cos curve. Summing
// in two smaller harmonics - each at its own frequency and drifting
// at its own rate relative to the fundamental - makes neighbouring
// crests rise and fall by different amounts instead of repeating
// identically, closer to how a real wave looks. Weights sum to 1 so
// the combined wobble still stays within a shape's own amp/thick.
const WAVE_HARMONICS = [
    { weight: 0.62, freq: 1,   phaseRate: 1,   offset: 0 },
    { weight: 0.25, freq: 1.9, phaseRate: 1.4, offset: 1.7 },
    { weight: 0.13, freq: 3.1, phaseRate: 0.6, offset: 4.1 },
];
const WAVE_MORPH_SECONDS = 6; // per shape-to-shape blend
const WAVE_DRIFT_SECONDS = 30; // top-to-bottom-and-back, where --wave-y-top is set
const WAVE_SPEED = 140;       // px/s, leftward - the brisk pace from the old load-in flourish, now the default on both desktop and mobile
const WAVE_FRAME_MS = 33;     // ~30fps is plenty for motion this slow
const WAVE_GRID = 26;         // must match the dot grid's background-size
const WAVE_DOT_RADIUS = 1.2;  // and its dot size
const WAVE_PEAK_ALPHA = 0.85;
// The dim dot grid drifts vertically at this slice of the wave's own
// speed (see panelDotGrid below), so it reads as the same current the
// wave rides on rather than a separate animation that merely happens
// to agree, even though the wave itself travels sideways.
const GRID_DRIFT_RATIO = 0.06; // ~8px/s at WAVE_SPEED - 0.1 (14px/s) read as too quick
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

// Shapes used to cycle through a fixed list of three, which - combined
// with the harmonics' own fixed phase rates above - eventually lines
// back up into an exact repeat: on a long enough visit the wave (and
// the panels that had been sitting off-screen advancing unseen, see
// waveFrame) would visibly snap back to an earlier moment, like a
// video looping. Picking a fresh random target every WAVE_MORPH_SECONDS
// instead - blended in with the same smoothstep curve a fixed list
// would have used - keeps the period/height/thickness (and with them
// whether the wave leans taller or flatter) continuously drifting
// instead of ever settling into a cycle, while staying just as smooth:
// each new target starts from exactly where the last blend ended, so
// there's no jump at the switch.
function randomWaveShape() {
    return {
        period: 900 + Math.random() * 400,
        amp: 40 + Math.random() * 25,
        thick: 55 + Math.random() * 40,
    };
}

let wavePhase = 0;
// The easter egg's temporary surge (see EASTER EGG below): scales the
// wave's height and speed, easing up from 1 and back down to 1 over
// WAVE_BOOST_SECONDS so it starts and ends without a jump.
const WAVE_BOOST_SECONDS = 6;
const WAVE_BOOST_PEAK = 1.6;
let waveBoostStart = null;
let waveBoost = 1;
let waveShapeFrom = randomWaveShape();
let waveShapeTo = randomWaveShape();
let waveMorphT = 0;
let waveDrift = 0;
let gridShift = 0;
let waveRaf = null;
const waveGeometry = new Map();

function currentWaveShape() {
    const t = waveMorphT * waveMorphT * (3 - 2 * waveMorphT);
    return {
        period: waveShapeFrom.period + (waveShapeTo.period - waveShapeFrom.period) * t,
        amp: waveShapeFrom.amp + (waveShapeTo.amp - waveShapeFrom.amp) * t,
        thick: waveShapeFrom.thick + (waveShapeTo.thick - waveShapeFrom.thick) * t,
    };
}

function panelWaveCanvas(panel) {
    let canvas = panel.querySelector(':scope > .wave-canvas');
    if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.className = 'wave-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        // Fired when the browser gives a canvas back after dropping it
        // (see RECOVERING THE CANVASES).
        canvas.addEventListener('contextrestored', rebuildWaveCanvases);
        panelDotGrid(panel).after(canvas); // lit dots over the dim ones
    }
    return canvas;
}

// The dim dot grid, which drifts up and down in step with the wave. It
// replaces the panel's CSS-only grid (.panel::before) and is moved by
// sliding its inner layer rather than repositioning a background: a
// slide is left to the graphics card, where the old way restyled every
// element in the panel and repainted the whole screen of dots on each
// tick - work that made the project rows stutter as they moved. The outer layer holds the panel's --safe-mask still while
// the dots move under it.
function panelDotGrid(panel) {
    let grid = panel.querySelector(':scope > .dot-grid');
    if (!grid) {
        grid = document.createElement('div');
        grid.className = 'dot-grid';
        grid.setAttribute('aria-hidden', 'true');
        grid.appendChild(document.createElement('div')).className = 'dot-grid-dots';
        panel.prepend(grid);
        panel.classList.add('has-dot-grid');
    }
    return grid;
}

// Each panel's size and where its dots are visible (--wave-y/--wave-scale,
// set in styles.css alongside that panel's --safe-mask) only change on
// resize, so they're cached - and the canvas resized - rather than
// re-read every frame.
// The canvas is only resized when its size actually changes, since
// resizing a canvas reallocates it and throws its pixels away.
function panelWaveGeometry(panel) {
    let g = waveGeometry.get(panel);
    if (!g) {
        const style = getComputedStyle(panel);
        const canvas = panelWaveCanvas(panel);
        const dpr = window.devicePixelRatio || 1;
        g = {
            ctx: canvas.getContext('2d'),
            dpr,
            width: panel.clientWidth,
            height: panel.clientHeight,
            y: parseFloat(style.getPropertyValue('--wave-y')) || 0.9,
            yTop: parseFloat(style.getPropertyValue('--wave-y-top')),
            scale: parseFloat(style.getPropertyValue('--wave-scale')) || 1,
            glow: parseFloat(style.getPropertyValue('--wave-glow')) || 0,
        };
        const width = Math.round(g.width * dpr);
        const height = Math.round(g.height * dpr);
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        waveGeometry.set(panel, g);
    }
    return g;
}

// Each lit dot's brightness is a gaussian of its vertical distance from
// the wave's centre line, with the shape's thickness setting its spread.
// Measuring the sine from 60% across rather than from x=0 keeps the
// visible middle of the wave steady while the period morphs - otherwise
// the right-hand side would visibly compress and stretch.
// Where the panel sets --wave-y-top (mobile), the centre line also
// glides between that and --wave-y on a cosine, so it eases in and out
// at each end and lingers where the dots are fully visible; it starts
// at --wave-y, so a still frame (reduced motion) sits there.
// Where the panel sets --wave-glow (an opacity), a soft accent haze is
// drawn under the dots along the same centre line, so it rises, falls
// and travels with the wave instead of sitting still behind it. It's
// painted as narrow vertical strips, each a gradient peaking at that
// column's centre line; at GLOW_STEP px wide, neighbouring strips differ
// too little to show a seam.
const GLOW_STEP = 8;

// Where a panel currently sits relative to the view - 0 once it's
// settled, but mid-slide it's partway off one side (see showPanel).
function panelOffsetX(panel, viewLeft = viewEl.getBoundingClientRect().left) {
    return panel.getBoundingClientRect().left - viewLeft;
}

// The accent colour only changes with the theme, so it's read from
// computed style once and cached (see resetWaveColours) instead of on
// every draw. The glow is likewise pre-rendered once per colour as a
// single 1px-wide column of its vertical gradient, which each strip
// then stretches into place - one drawImage per strip rather than
// building a fresh gradient object for every strip of every frame.
const GLOW_SPRITE_HEIGHT = 512;
let accentRgb = null;
const glowSprites = new Map();

function waveAccent() {
    if (accentRgb === null) {
        accentRgb = getComputedStyle(document.documentElement).getPropertyValue('--color-accent-rgb').trim();
    }
    return accentRgb;
}

function glowSprite(rgb, glow) {
    const key = `${rgb}|${glow}`;
    let sprite = glowSprites.get(key);
    if (!sprite) {
        sprite = document.createElement('canvas');
        sprite.width = 1;
        sprite.height = GLOW_SPRITE_HEIGHT;
        const sctx = sprite.getContext('2d');
        const grad = sctx.createLinearGradient(0, 0, 0, GLOW_SPRITE_HEIGHT);
        grad.addColorStop(0, `rgba(${rgb}, 0)`);
        grad.addColorStop(0.25, `rgba(${rgb}, ${glow * 0.35})`);
        grad.addColorStop(0.5, `rgba(${rgb}, ${glow})`);
        grad.addColorStop(0.75, `rgba(${rgb}, ${glow * 0.35})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        sctx.fillStyle = grad;
        sctx.fillRect(0, 0, 1, GLOW_SPRITE_HEIGHT);
        glowSprites.set(key, sprite);
    }
    return sprite;
}

function drawWave(panel, offsetX = panelOffsetX(panel)) {
    const { ctx, dpr, width, height, y, yTop, scale, glow } = panelWaveGeometry(panel);
    // The wave is laid out in view coordinates rather than the panel's
    // own (offsetX), so while two panels slide past each other their
    // waves meet at the seam as one continuous line instead of each
    // carrying its own copy along - which showed as a visible break
    // between them.
    const shape = currentWaveShape();
    const centreY = Number.isNaN(yTop) ? y : y + (yTop - y) * (1 - Math.cos(2 * Math.PI * waveDrift)) / 2;
    const mid = height * centreY;
    const amp = shape.amp * scale * waveBoost;
    const sigma = (shape.thick * scale) * 0.4;
    const reach = sigma * 3;
    const center = width * 0.6;
    const rgb = waveAccent();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = `rgb(${rgb})`;
    const half = WAVE_GRID / 2;
    // The dim grid's rows are shifted by gridShift (see panelDotGrid
    // and AMBIENT DRIFT in styles.css), so the lit dots drawn here need the same
    // row offset each frame or they drift out of register with it,
    // producing a moiré between the two layers instead of one grid.
    const rowPhase = ((half + gridShift) % WAVE_GRID + WAVE_GRID) % WAVE_GRID;
    const centreAt = (x) => {
        const theta = (2 * Math.PI * (x + offsetX - center)) / shape.period;
        let wobble = 0;
        for (const h of WAVE_HARMONICS) {
            wobble += h.weight * Math.sin(theta * h.freq + wavePhase * h.phaseRate + h.offset);
        }
        return mid + amp * wobble;
    };

    if (glow > 0) {
        const radius = reach * 2.5 + 40;
        const sprite = glowSprite(rgb, glow);
        for (let x = 0; x < width; x += GLOW_STEP) {
            const c = centreAt(x + GLOW_STEP / 2);
            ctx.drawImage(sprite, x, c - radius, GLOW_STEP, radius * 2);
        }
    }

    for (let x = half; x < width; x += WAVE_GRID) {
        const c = centreAt(x);
        const firstRow = Math.max(0, Math.ceil((c - reach - rowPhase) / WAVE_GRID));
        for (let dotY = firstRow * WAVE_GRID + rowPhase; dotY <= c + reach && dotY < height; dotY += WAVE_GRID) {
            const d = (dotY - c) / sigma;
            ctx.globalAlpha = WAVE_PEAK_ALPHA * Math.exp(-0.5 * d * d);
            ctx.beginPath();
            ctx.arc(x, dotY, WAVE_DOT_RADIUS, 0, 2 * Math.PI);
            ctx.fill();
        }
    }
    ctx.globalAlpha = 1;
    // Keeps the dim grid's rows in step with the rowPhase the lit dots
    // above were just drawn at (see panelDotGrid).
    panelDotGrid(panel).firstChild.style.translate = `0 ${gridShift}px`;
}

// Redraws straight away rather than on the next tick - but only the
// panels on screen: off-screen ones are drawn by waveFrame the moment
// they start sliding in, so drawing them here too (as page load, resize
// and theme changes all used to) was just extra startup work. Under
// reduced motion every panel stays in place and only fades, so they all
// count as on screen and are all drawn.
function drawAllWaves() {
    panels.forEach((panel) => {
        const offsetX = panelOffsetX(panel);
        if (Math.abs(offsetX) < panelWaveGeometry(panel).width) drawWave(panel, offsetX);
    });
}

// Drops the cached accent colour and glow (see waveAccent) after a theme
// change and redraws straight away, so still panels (and reduced
// motion) pick up the new colour too.
function resetWaveColours() {
    accentRgb = null;
    glowSprites.clear();
    drawAllWaves();
}

let waveLastTime = null;
let waveLastDraw = -Infinity;
let waveLastOffsets = [];

// Only panels at least partly on screen are redrawn each tick - each
// one is a full-screen canvas, so redrawing (and re-uploading) the
// three sitting off-screen cost several times the work of the one
// actually visible. The shared clock below still advances every tick
// regardless, and a panel is drawn on the very frame it starts sliding
// back into view, so it never shows a stale frame from when it was
// last visible - which is what once made a panel returning after a
// while jump to wherever the wave had since moved.
function waveFrame(now) {
    if (waveLastTime !== null) {
        const dt = Math.min((now - waveLastTime) / 1000, 0.1);
        // Not wrapped mod 2*PI: wavePhase feeds three harmonics at
        // different phaseRate multiples (see drawWave), and wrapping
        // it by exactly 2*PI only leaves the freq:1 term unchanged -
        // the others land at a different point in their own cycle
        // each time, a real jump in the rendered wave every time this
        // wrapped around (every few seconds at the current speed).
        // Left to grow, a double still carries ample precision for
        // any realistic session length.
        if (waveBoostStart !== null) {
            const t = (now - waveBoostStart) / 1000 / WAVE_BOOST_SECONDS;
            waveBoost = t >= 1 ? 1 : 1 + WAVE_BOOST_PEAK * Math.sin(Math.PI * Math.max(t, 0));
            if (t >= 1) waveBoostStart = null;
        }
        wavePhase += (2 * Math.PI * WAVE_SPEED * waveBoost * dt) / currentWaveShape().period;
        waveMorphT += dt / WAVE_MORPH_SECONDS;
        if (waveMorphT >= 1) {
            waveMorphT = 0;
            waveShapeFrom = waveShapeTo;
            waveShapeTo = randomWaveShape();
        }
        waveDrift = (waveDrift + dt / WAVE_DRIFT_SECONDS) % 1;
        gridShift = (gridShift - WAVE_SPEED * GRID_DRIFT_RATIO * dt) % WAVE_GRID;
    }
    waveLastTime = now;
    // Every position is read up front, before drawWave writes any
    // style, so reading them never forces an extra style/layout pass.
    const viewLeft = viewEl.getBoundingClientRect().left;
    const offsets = panels.map(panel => panelOffsetX(panel, viewLeft));
    // Every panel sits in place and the inactive ones are only faded
    // out, so only the ones showing - the active one, plus the one
    // still fading out of a switch - are worth drawing.
    const showing = panels.map(panel => getComputedStyle(panel).opacity !== '0');
    // Mid-slide, redraw every frame rather than at the usual reduced
    // rate: the wave is positioned from where each panel sat when it
    // was drawn, so a stale frame would leave the two halves out of
    // line at the seam for as long as it stayed on screen.
    const sliding = offsets.some((offset, i) => offset !== waveLastOffsets[i]);
    if (sliding || now - waveLastDraw >= WAVE_FRAME_MS) {
        panels.forEach((panel, i) => {
            if (showing[i] && Math.abs(offsets[i]) < panelWaveGeometry(panel).width) drawWave(panel, offsets[i]);
        });
        waveLastOffsets = offsets;
        waveLastDraw = now;
    }
    waveRaf = requestAnimationFrame(waveFrame);
}

function syncWaveMotion() {
    drawAllWaves();
    if (reducedMotionQuery.matches) {
        cancelAnimationFrame(waveRaf);
        waveRaf = null;
    } else if (waveRaf === null) {
        waveLastTime = null;
        waveRaf = requestAnimationFrame(waveFrame);
    }
}

// RESIZING
// Some browsers fire resize many times a frame while a window is dragged,
// and phones fire it as the address bar slides in and out, so the work is
// done at most once a frame: re-measuring the waves and the nav indicator.
let resizeFrame = null;
window.addEventListener('resize', () => {
    if (resizeFrame !== null) return;
    resizeFrame = requestAnimationFrame(() => {
        resizeFrame = null;
        waveGeometry.clear();
        drawAllWaves();
        moveNavIndicatorToActive(true);
    });
});
// A panel can also change size with no resize event at all: opened from
// the home screen, iOS settles the app's final height (around the status
// bar and home indicator) after the page has loaded, without telling the
// window. The canvas kept its first size and the browser stretched it to
// fit, pulling the lit dots out of line with the dim grid. Watching the
// panels themselves catches every size change, whatever caused it.
if ('ResizeObserver' in window) {
    let observedFrame = null;
    const panelSizes = new ResizeObserver((entries) => {
        entries.forEach((entry) => waveGeometry.delete(entry.target));
        if (observedFrame !== null) return;
        observedFrame = requestAnimationFrame(() => {
            observedFrame = null;
            drawAllWaves();
            moveNavIndicatorToActive(true);
        });
    });
    panels.forEach((panel) => panelSizes.observe(panel));
}
reducedMotionQuery.addEventListener('change', syncWaveMotion);

// RECOVERING THE CANVASES
// Browsers can throw away a canvas's pixels while the page is out of
// sight - a background tab, a locked phone, a sleeping computer, or the
// graphics driver restarting - and don't always show what's drawn on it
// afterwards until something else repaints that part of the screen.
// Left open long enough, the wave would vanish that way and stay gone
// until switching panel slid a fresh paint over it. So whenever the page
// comes back into view (or the browser reports a canvas restored), the
// canvases - and the glow sprites drawn from - are replaced with new
// ones and drawn straight away.
function rebuildWaveCanvases() {
    panels.forEach((panel) => {
        const old = panel.querySelector(':scope > .wave-canvas');
        if (old) old.remove();
    });
    waveGeometry.clear();
    glowSprites.clear();
    drawAllWaves();
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') rebuildWaveCanvases();
});
// Back from the back/forward cache, or a page the browser froze to save
// power, which don't always count as becoming visible.
window.addEventListener('pageshow', (e) => { if (e.persisted) rebuildWaveCanvases(); });
document.addEventListener('resume', rebuildWaveCanvases);
// The dots take the accent colour, which changes with the theme.
new MutationObserver(resetWaveColours)
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', resetWaveColours);
syncWaveMotion();

// EASTER EGG
// Typing "wave" anywhere (outside a text field), or tapping the name on
// Home five times quickly, sends the wave surging for a few seconds. Under
// reduced motion there's no animation to boost, so it only says hi.
function surfsUp() {
    showToast("\u{1F30A} Surf's up!");
    if (reducedMotionQuery.matches) return;
    waveBoostStart = performance.now();
}

let typedKeys = '';
document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.key.length !== 1 || modalOpen()) return;
    const target = e.target;
    if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    typedKeys = (typedKeys + e.key.toLowerCase()).slice(-4);
    if (typedKeys === 'wave') {
        typedKeys = '';
        surfsUp();
    }
});

const heroName = document.querySelector('.hero-title .name');
if (heroName) {
    let taps = [];
    heroName.addEventListener('click', () => {
        const now = performance.now();
        taps = taps.filter(t => now - t < 2000).concat(now);
        if (taps.length >= 5) {
            taps = [];
            surfsUp();
        }
    });
}

// COMMAND MENU
// Cmd/Ctrl+K (or the header's shortcut button) opens a small searchable
// list of everything you can do on the site - jump to a panel, copy the
// email, open a profile, flip the theme or print. Type to filter,
// arrows to move, Enter to run.
const cmdk = document.querySelector('.cmdk');
if (cmdk && typeof cmdk.showModal === 'function') {
    const input = cmdk.querySelector('.cmdk-input');
    const list = cmdk.querySelector('.cmdk-list');
    const empty = cmdk.querySelector('.cmdk-empty');
    const trigger = document.querySelector('.cmdk-trigger');
    const email = emailCard ? emailCard.getAttribute('data-email') : null;
    const isApple = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
    if (trigger && !isApple) trigger.querySelector('.cmdk-key').textContent = 'Ctrl K';

    const openUrl = (url) => window.open(url, '_blank', 'noopener');
    const downloadFile = (href) => {
        const a = document.createElement('a');
        a.href = href;
        a.download = '';
        a.click();
    };
    const commands = [
        { label: 'Go to Home', hint: '1', keywords: 'start intro', run: () => showPanel('home') },
        { label: 'Go to About', hint: '2', keywords: 'education skills', run: () => showPanel('about') },
        { label: 'Go to Projects', hint: '3', keywords: 'work portfolio', run: () => showPanel('projects') },
        { label: 'Go to Contact', hint: '4', keywords: 'reach hire', run: () => showPanel('contact') },
        email && {
            label: 'Copy email address', hint: email, keywords: 'mail contact',
            run: () => {
                const fallback = () => { window.location.href = `mailto:${email}`; };
                if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback();
                navigator.clipboard.writeText(email).then(() => showToast('Email copied to clipboard'), fallback);
            },
        },
        { label: 'Open GitHub', hint: 'github.com/Xeoul', keywords: 'code repos', run: () => openUrl('https://github.com/Xeoul') },
        { label: 'Open LinkedIn', hint: 'vincentlam812', keywords: 'profile', run: () => openUrl('https://www.linkedin.com/in/vincentlam812') },
        { label: 'Download resume', hint: 'PDF', keywords: 'cv download', run: () => downloadFile('Vincent_Lam_Resume.pdf') },
        { label: 'Save contact card', hint: '.vcf', keywords: 'vcard address book download', run: () => { window.location.href = 'vincent-lam.vcf'; } },
        themeToggle && { label: 'Toggle light / dark theme', keywords: 'dark mode appearance', run: () => themeToggle.click() },
        { label: 'Print / save as PDF', keywords: 'print page', run: () => window.print() },
    ].filter(Boolean);

    let shown = [];
    let activeIndex = 0;

    function setActive(index) {
        activeIndex = index;
        [...list.children].forEach((item, i) => item.setAttribute('aria-selected', String(i === index)));
        const active = list.children[index];
        if (active) {
            input.setAttribute('aria-activedescendant', active.id);
            active.scrollIntoView({ block: 'nearest' });
        } else {
            input.removeAttribute('aria-activedescendant');
        }
    }

    function render() {
        const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
        shown = commands.filter(cmd => {
            const text = `${cmd.label} ${cmd.keywords || ''}`.toLowerCase();
            return terms.every(term => text.includes(term));
        });
        list.replaceChildren(...shown.map((cmd, i) => {
            const item = document.createElement('li');
            item.id = `cmdk-option-${i}`;
            item.className = 'cmdk-item';
            item.setAttribute('role', 'option');
            const label = document.createElement('span');
            label.textContent = cmd.label;
            item.appendChild(label);
            if (cmd.hint) {
                const hint = document.createElement('span');
                hint.className = 'cmdk-hint';
                hint.textContent = cmd.hint;
                item.appendChild(hint);
            }
            item.addEventListener('mousemove', () => { if (activeIndex !== i) setActive(i); });
            item.addEventListener('click', () => runCommand(i));
            return item;
        }));
        empty.hidden = shown.length > 0;
        setActive(shown.length ? 0 : -1);
    }

    // Closed first so the dialog hands focus back before the command
    // runs - otherwise it would undo e.g. showPanel's own focus move.
    function runCommand(index) {
        const cmd = shown[index];
        if (!cmd) return;
        cmdk.close();
        cmd.run();
    }

    function openMenu() {
        if (cmdk.open) return;
        input.value = '';
        render();
        cmdk.showModal();
        input.focus();
    }

    input.addEventListener('input', render);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!shown.length) return;
            const step = e.key === 'ArrowDown' ? 1 : -1;
            setActive((activeIndex + step + shown.length) % shown.length);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            runCommand(activeIndex);
        }
    });

    // A click on the backdrop lands on the <dialog> itself (the box
    // inside fills the rest), so that's the cue to close.
    cmdk.addEventListener('click', (e) => {
        if (e.target === cmdk) cmdk.close();
    });

    if (trigger) trigger.addEventListener('click', openMenu);

    document.addEventListener('keydown', (e) => {
        if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            if (cmdk.open) cmdk.close();
            else openMenu();
        }
    });
}

// The one GitHub request below goes through here. Unauthenticated calls
// to the API are capped at 60 an hour per visitor, so the part of the
// response actually used is kept for a few minutes rather than fetched on
// every page load: only that summary is stored, not the raw response.
// Storage can throw in private-browsing/locked-down contexts, in which
// case this just falls back to fetching every time.
// The cache is only as trustworthy as everything else on this origin:
// the demos under xeoul.github.io/<app>/ share it. So what comes back -
// from the cache or the API - is checked before it's shown (numbers are
// numbers, links go to github.com), and anything off hides the section
// like a failed request would.
const GITHUB_CACHE_MS = 10 * 60 * 1000;
const isCount = (n) => Number.isInteger(n) && n >= 0;
const isGitHubUrl = (url) => typeof url === 'string' && url.startsWith('https://github.com/');
const daysSince = (date) => Math.max(0, Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000)));

function fetchGitHub(path, summarize) {
    // v4: the repos summary now also carries the "Now" repo's last push
    // (see NOW), so summaries cached in an older shape are ignored
    // rather than shown without it.
    const key = `github-v4:${path}`;
    try {
        const cached = JSON.parse(localStorage.getItem(key));
        if (cached && Date.now() - cached.time < GITHUB_CACHE_MS) {
            return Promise.resolve(cached.data);
        }
    } catch (e) {
        // Fall through to a fresh fetch.
    }
    return fetch(`https://api.github.com${path}`, {
        headers: { 'Accept': 'application/vnd.github+json' }
    })
        .then(res => {
            if (!res.ok) throw new Error(`GitHub API error ${res.status}`);
            return res.json();
        })
        .then(json => {
            const data = summarize(json);
            try {
                localStorage.setItem(key, JSON.stringify({ time: Date.now(), data }));
            } catch (e) {
                // Not cached this time - still shown.
            }
            return data;
        }, () => fromSnapshot(path).then(summarize));
}

// When the API can't be reached (above all the 60-an-hour limit), the
// same answers come from /github.json, a copy saved every night by
// .github/workflows/snapshot.yml. It's fetched at most once a page load
// and goes through the same checks as a live answer. Not cached in
// localStorage, so the live API is tried again on the next visit.
let snapshot = null;
function fromSnapshot(path) {
    snapshot = snapshot || fetch('/github.json').then(res => {
        if (!res.ok) throw new Error(`Snapshot error ${res.status}`);
        return res.json();
    });
    return snapshot.then(({ responses }) => {
        const json = responses && responses[path];
        if (!Array.isArray(json)) throw new Error(`Not in the snapshot: ${path}`);
        return json;
    });
}

// MORE ON GITHUB: the most recently updated public repos under
// Projects, so new work shows up without editing the page. Forks,
// archived repos, this site's own repo and anything not pushed to in
// the last year are left out - an old repo says less about current
// work than an empty list does. On a phone CSS
// shows only the heading, which links to the full list (see
// .repo-list in styles.css).
// Fails closed like the rest: the section stays hidden on error or if
// nothing is left after filtering.
// The same response also says when this site's own repo was last pushed
// to, which the Contact footer shows as "Updated <date>" - so that line
// costs no request of its own.
// NOW: the same goes for the Home "Now" line's repo (data-now-repo). Its
// last push is shown as "· updated 3 days ago", so the line dates itself;
// once the repo has gone quiet for NOW_STALE_MS the line is hidden rather
// than claim old work is current. If GitHub can't be reached it stays,
// just undated.
// ACTIVITY: under that line, the newest commit on each of the few most
// recently pushed repos ("aegis  README: 188 tests  1d"), so new work
// shows on Home without editing the page. Featured projects count here -
// they're the work to show - but the site's own repo doesn't. Merge
// commits and dependency bumps say nothing, so the newest commit that
// isn't one is used. One request per repo, cached like the rest; fails
// closed (the list stays hidden).
const REPO_LIMIT = 6;
const ACTIVITY_LIMIT = 3;
const NOISE_COMMIT = /^(Merge (pull request|branch)|Bump |chore\(deps)/i;
const REPO_STALE_MS = 365 * 24 * 60 * 60 * 1000;
const NOW_STALE_MS = 60 * 24 * 60 * 60 * 1000;
const moreRepos = document.querySelector('.more-repos[data-github-user]');
const lastUpdated = document.querySelector('.last-updated');
const heroNow = document.querySelector('.hero-now[data-now-repo]');
const activity = heroNow && heroNow.querySelector('.hero-activity');
if (moreRepos || lastUpdated || heroNow) {
    const username = (moreRepos || document.querySelector('[data-github-user]')).getAttribute('data-github-user');
    const siteRepo = `${username}.github.io`.toLowerCase();
    // Repos already featured in the catalog above aren't listed twice,
    // and any named in data-exclude aren't listed at all.
    const excluded = (moreRepos ? moreRepos.getAttribute('data-exclude') || '' : '').toLowerCase().split(/[\s,]+/).filter(Boolean);
    const featured = new Set([...document.querySelectorAll('.project[data-repo]')]
        .map(el => el.getAttribute('data-repo').toLowerCase())
        .concat(excluded));
    const ownRepo = r => !r.fork && !r.archived && r.name.toLowerCase() !== siteRepo
        && r.name.toLowerCase() !== username.toLowerCase() && Date.now() - new Date(r.pushed_at) < REPO_STALE_MS;
    const reposData = fetchGitHub(`/users/${username}/repos?sort=pushed&per_page=30`, repos => {
        const site = repos.find(r => r.name.toLowerCase() === siteRepo);
        const nowName = heroNow ? heroNow.getAttribute('data-now-repo').toLowerCase() : null;
        const nowRepo = nowName && repos.find(r => r.name.toLowerCase() === nowName);
        return {
            updated: site ? site.pushed_at : null,
            nowPushed: nowRepo ? nowRepo.pushed_at : null,
            active: repos
                .filter(r => ownRepo(r) && !excluded.includes(r.name.toLowerCase())
                    && Date.now() - new Date(r.pushed_at) < NOW_STALE_MS)
                .slice(0, ACTIVITY_LIMIT)
                .map(r => r.name),
            repos: repos
                .filter(r => ownRepo(r) && !featured.has(r.name.toLowerCase()))
                .slice(0, REPO_LIMIT)
                .map(r => ({ name: r.name, url: r.html_url, language: r.language, stars: r.stargazers_count })),
        };
    });

    if (lastUpdated) {
        reposData.then(({ updated }) => {
            const date = typeof updated === 'string' && new Date(updated);
            if (!date || Number.isNaN(date.getTime())) return;
            const time = lastUpdated.querySelector('time');
            time.dateTime = updated;
            time.textContent = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            lastUpdated.hidden = false;
        }).catch(() => {});
    }

    if (heroNow) {
        reposData.then(({ nowPushed }) => {
            const date = typeof nowPushed === 'string' && new Date(nowPushed);
            if (!date || Number.isNaN(date.getTime())) return;
            const age = Date.now() - date.getTime();
            if (age > NOW_STALE_MS) {
                heroNow.hidden = true;
                return;
            }
            const days = daysSince(date);
            const ago = days < 14
                ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(-days, 'day')
                : new Intl.RelativeTimeFormat('en').format(-Math.floor(days / 7), 'week');
            const label = heroNow.querySelector('.hero-now-date');
            label.textContent = ` · updated ${ago}`;
            label.title = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            label.hidden = false;
        }).catch(() => {});
    }

    if (activity) {
        reposData
            .then(({ active }) => Promise.all((Array.isArray(active) ? active : []).filter(name => typeof name === 'string')
                .map(name => fetchGitHub(`/repos/${username}/${encodeURIComponent(name)}/commits?per_page=10`, commits => {
                    const commit = commits.find(c => c && c.commit && !NOISE_COMMIT.test(c.commit.message));
                    return commit && {
                        repo: name,
                        // First line only, without the "(#45)" PR number.
                        message: commit.commit.message.split('\n')[0].replace(/\s*\(#\d+\)$/, ''),
                        url: commit.html_url,
                        date: commit.commit.committer.date,
                    };
                }).catch(() => null))))
            .then(items => {
                items = items
                    .filter(item => item && typeof item.repo === 'string' && typeof item.message === 'string'
                        && isGitHubUrl(item.url) && !Number.isNaN(new Date(item.date).getTime()))
                    .sort((a, b) => new Date(b.date) - new Date(a.date));
                if (!items.length) return;
                items.forEach(item => {
                    const li = document.createElement('li');
                    const link = document.createElement('a');
                    link.href = item.url;
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                    const repo = document.createElement('span');
                    repo.className = 'hero-activity-repo';
                    repo.textContent = item.repo;
                    const message = document.createElement('span');
                    message.className = 'hero-activity-message';
                    message.textContent = item.message;
                    const time = document.createElement('time');
                    time.dateTime = item.date;
                    const days = daysSince(new Date(item.date));
                    time.textContent = days < 1 ? 'today' : days < 14 ? `${days}d` : days < 60 ? `${Math.floor(days / 7)}w` : `${Math.floor(days / 30)}mo`;
                    link.append(repo, message, time);
                    li.appendChild(link);
                    activity.appendChild(li);
                });
                activity.hidden = false;
            })
            .catch(() => {});
    }

    if (moreRepos) reposData
        .then(({ repos }) => {
            repos = repos.filter(repo => typeof repo.name === 'string' && isGitHubUrl(repo.url));
            if (!repos.length) return;
            const list = moreRepos.querySelector('.repo-list');
            repos.forEach(repo => {
                const item = document.createElement('li');
                const link = document.createElement('a');
                link.className = 'repo-link';
                link.href = repo.url;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                const name = document.createElement('span');
                name.className = 'repo-name';
                name.textContent = repo.name;
                link.appendChild(name);
                const language = typeof repo.language === 'string' ? repo.language : null;
                const meta = [language, isCount(repo.stars) && repo.stars > 0 ? `★ ${repo.stars}` : null].filter(Boolean).join(' · ');
                if (meta) {
                    const metaEl = document.createElement('span');
                    metaEl.className = 'repo-meta';
                    metaEl.textContent = meta;
                    link.appendChild(metaEl);
                }
                item.appendChild(link);
                list.appendChild(item);
            });
            moreRepos.hidden = false;
        })
        .catch(() => {});
}

// CARD LIGHT
// A soft glow under the pointer on cards (see CARDS in styles.css): the
// pointer's spot inside the card goes into --mx/--my. Mouse and pen
// only - a finger has no hover to follow.
// A mouse can report several moves a frame, so only the latest is applied,
// once a frame.
document.querySelectorAll('.focus-card, .project-card, .contact-card, .contact-email, .case-pager a').forEach(card => {
    let pending = null;
    card.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        if (pending === null) {
            requestAnimationFrame(() => {
                if (pending === null) return; // the pointer left first
                const box = card.getBoundingClientRect();
                card.style.setProperty('--mx', `${pending.x - box.left}px`);
                card.style.setProperty('--my', `${pending.y - box.top}px`);
                pending = null;
            });
        }
        pending = { x: e.clientX, y: e.clientY };
    }, { passive: true });
    card.addEventListener('pointerleave', () => {
        pending = null;
        card.style.removeProperty('--mx');
        card.style.removeProperty('--my');
    });
});

// LINKS TO ONE PROJECT
// A hash is either "#panel" or "#projects/<slug>", which shows the
// catalog with that project's card scrolled into view and briefly
// outlined - where a case study's back link returns to. Following a
// link out of a card first points the address bar at the card (replaced,
// not pushed), so Back from the page it opens lands on it again.
const projectCards = [...document.querySelectorAll('#projects .project[data-slug]')];

function parseHash() {
    const [panel, project] = window.location.hash.slice(1).split('/');
    return { panel: panel || 'home', project: project || null };
}

function markProject(slug) {
    const card = projectCards.find(c => c.dataset.slug === slug) || null;
    projectCards.forEach(c => c.classList.toggle('is-target', c === card));
    return card;
}

function openProject(slug) {
    const card = markProject(slug);
    if (!card) return;
    // The catalog scrolls on its own. Measured by hand rather than
    // scrollIntoView(), which would also scroll the view sideways
    // toward a panel that's still sliding in - and from the layout, not
    // the screen, since the panel's content is still scaled down then.
    const panel = card.closest('.panel');
    const top = offsetWithin(card, panel) - panel.scrollTop;
    if (top < 0 || top + card.offsetHeight > panel.clientHeight) panel.scrollTop += top - 16;
}

function showFromHash(animate) {
    const { panel, project } = parseHash();
    showPanel(panel, false, animate);
    if (panel === 'projects' && project) openProject(project);
    else markProject(null);
}

projectCards.forEach(card => {
    card.querySelectorAll('a[href]').forEach(link => {
        link.addEventListener('click', () => {
            if (parseHash().panel !== 'projects') return;
            const hash = `#projects/${card.dataset.slug}`;
            if (window.location.hash !== hash) history.replaceState(null, '', hash);
        });
    });
});

// CARD TO CASE STUDY
// The browser animates between pages on its own (see CARD TO CASE STUDY
// in styles.css); this names the title and picture that should grow
// from one page into the other. A case study names its own pair; Home
// names the pair on the card for the page being opened (as it's left)
// or the card in the hash (as it's shown again, coming back). Names are
// set only for that one switch, since two elements sharing a name would
// cancel it.
const casePage = document.querySelector('.case-study');
const CASE_PATH = /^\/(?:projects|writing)\/([^/]+)\/$/;

function morphParts(slug) {
    if (casePage) return { title: casePage.querySelector('.case-title'), media: casePage.querySelector('.case-preview') };
    const card = projectCards.find(c => c.dataset.slug === slug);
    return card ? { card, title: card.querySelector('.project-title'), media: card.querySelector('.project-preview') } : null;
}

function nameMorph(parts) {
    if (!parts) return () => {};
    if (parts.title) parts.title.style.viewTransitionName = 'morph-title';
    if (parts.media) parts.media.style.viewTransitionName = 'morph-media';
    return () => {
        if (parts.title) parts.title.style.viewTransitionName = '';
        if (parts.media) parts.media.style.viewTransitionName = '';
    };
}

window.addEventListener('pageswap', (e) => {
    if (!e.viewTransition) return;
    const to = e.activation && e.activation.entry && e.activation.entry.url;
    const match = to && new URL(to).pathname.match(CASE_PATH);
    const clear = nameMorph(casePage ? morphParts() : match && morphParts(match[1]));
    // Kept on the page if it's cached for Back, so cleared on return.
    window.addEventListener('pageshow', clear, { once: true });
});

window.addEventListener('pagereveal', (e) => {
    if (!e.viewTransition) return;
    let parts = null;
    if (casePage) {
        parts = morphParts();
        document.documentElement.classList.add('morph-in');
    } else {
        const { panel, project } = parseHash();
        parts = panel === 'projects' && project ? morphParts(project) : null;
        if (parts) parts.card.classList.remove('below-fold');
        if (parts) parts.card.classList.add('morph-target');
    }
    const clear = nameMorph(parts);
    e.viewTransition.finished.finally(() => {
        clear();
        if (parts && parts.card) parts.card.classList.remove('morph-target');
    });
});

// LEAVING PRINT
// The print layout (see PRINT in styles.css) lays every panel out in
// place, one after another. Coming back from it - after printing, or on
// cancelling the print dialog - the screen layout's transitions would
// animate each panel from there back to its off-screen spot: three
// panels sweeping across the one you were on. .printing switches
// transitions off until the screen layout is back and has been painted.
// The wave canvases are re-measured too, in case the print layout
// resized the page while it was up.
const rootEl = document.documentElement;
window.addEventListener('beforeprint', () => rootEl.classList.add('printing'));
window.addEventListener('afterprint', () => {
    void document.body.offsetWidth; // apply the screen layout now, while transitions are still off
    requestAnimationFrame(() => requestAnimationFrame(() => {
        rootEl.classList.remove('printing');
        waveGeometry.clear();
        drawAllWaves();
        moveNavIndicatorToActive(true);
    }));
});

// INITIALIZE ON PAGE LOAD
document.addEventListener('DOMContentLoaded', () => {
    showFromHash(false);
    // Pages outside the four panels (a case study, the 404) mark their
    // section's nav link active in the markup - place the pill under it.
    moveNavIndicatorToActive(true);

    // Home's .reveal children play their first entrance as a CSS
    // animation (.init-pending, see CONTENT ENTRANCE in styles.css).
    // Once it ends, the class comes off so later visits to Home use the
    // same .panel.active transition as every other panel - otherwise the
    // animation's final state would keep them visible even off-screen.
    document.querySelectorAll('.reveal.init-pending').forEach(el => {
        el.addEventListener('animationend', () => el.classList.remove('init-pending'), { once: true });
    });

    syncThemeToggle();
});

// PIXEL PET
// A small golden-brown pixel chihuahua that walks along the bottom of the
// screen (on top of the tab bar on phones). It is drawn on a canvas from
// the character maps below ('.' empty, c fur, s ear tip, m muzzle and
// chest, e eye, n nose); the dark outline is added around whatever is filled.
//   - It follows the pointer along the x axis: a run when the pointer is far,
//     a walk when it is closer, and it sits and wags when it has arrived. On a
//     touch screen it runs to wherever you last tapped.
//   - With nothing happening it wanders, then lies down and sleeps; any
//     movement wakes it.
//   - Clicking or tapping it makes it jump and bark.
//   - Bring the pointer down by the ground, next to him, and he plays: he
//     jumps at it, higher the higher it is, and snaps at it at the top of
//     each jump.
// It never takes clicks itself (the page decides from the click position),
// stops when the tab is hidden, and with reduced motion it only sits.
(() => {
    // The strip it walks in, fixed along the bottom of the screen (see .pet-ground).
    const ground = document.createElement('div');
    ground.className = 'pet-ground';
    ground.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ground);
    // Where the strip sits only changes with the window's size, so it's
    // measured then rather than every frame - reading layout each frame,
    // right after the wave has written its styles, made the browser redo
    // the page's layout 60 times a second.
    let groundTop = 0, groundBottom = 0, groundWidth = 0;
    const measureGround = () => {
        const r = ground.getBoundingClientRect();
        groundTop = r.top; groundBottom = r.bottom; groundWidth = ground.clientWidth;
    };
    measureGround();
    window.addEventListener('resize', measureGround);
    const W = 16, H = 10, PX = 2, SIZE = (W + 2) * PX;
    const TOP = [
        '..........s...s.',
        '..........cc.cc.',
        'cc........ccccc.',
        'c.........ccecc.',
        '.c........cccmmn',
        '..cccccccccc....',
        '..cccccccccmm...',
        '...cccccccc.....',
    ];
    const TAIL_FLICK = ['..', 'cc', '.c']; // the tail dropped, for the wag
    const LEGS = {
        stand: ['...c.c...c.c....', '...c.c...c.c....'],
        stepA: ['..c...c...c...c.', '..c...c...c...c.'],
        stepB: ['....cc.....cc...', '....cc.....cc...'],
        sit:   ['..cccc....c.c...', '..cccc....c.c...'],
    };
    // Mouth open: a gap before the nose.
    const chompRows = () => { const r = stand(LEGS.stand); r[4] = r[4].slice(0, 13) + '..n'; return r; };
    const LIE = [
        '................', '................', '................',
        '..........s...s.', '..........cc.cc.', '..........ccccc.', 'cc........ccecc.',
        '.cccccccccccmmn.'.padEnd(16, '.'), '..cccccccccccc..', '...cccccccccc...',
    ];
    const COLORS = { c: '#c8883a', s: '#9a5f22', m: '#e8bc78', e: '#1d1a24', n: '#2a2020', o: '#2a2438' };
    const frame = rows => {
        const map = rows.map(r => r.padEnd(W, '.'));
        const cv = document.createElement('canvas');
        cv.width = W + 2; cv.height = H + 2;
        const g = cv.getContext('2d');
        const filled = (x, y) => x >= 0 && y >= 0 && x < W && y < H && map[y][x] !== '.';
        for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) {
            if (filled(x, y)) continue;
            if (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)) { g.fillStyle = COLORS.o; g.fillRect(x + 1, y + 1, 1, 1); }
        }
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const ch = map[y][x]; if (ch === '.') continue;
            g.fillStyle = COLORS[ch] || COLORS.c; g.fillRect(x + 1, y + 1, 1, 1);
        }
        return cv;
    };
    const stand = (legs, flick) => {
        const rows = [...TOP, ...legs];
        if (flick) for (let i = 0; i < 3; i++) rows[2 + i] = TAIL_FLICK[i] + rows[2 + i].slice(2);
        return rows;
    };
    const frames = {
        stand: frame(stand(LEGS.stand)), stepA: frame(stand(LEGS.stepA)), stepB: frame(stand(LEGS.stepB)),
        sit: frame(stand(LEGS.sit)), sitWag: frame(stand(LEGS.sit, true)),
        lie: frame(LIE), chomp: frame(chompRows()),
    };
    const pet = document.createElement('canvas');
    pet.className = 'pixel-pet';
    pet.width = W + 2; pet.height = H + 2;
    pet.style.width = SIZE + 'px';
    pet.style.height = (H + 2) * PX + 'px';
    pet.setAttribute('aria-hidden', 'true');
    ground.appendChild(pet);
    const bubble = document.createElement('span');
    bubble.className = 'pixel-pet-bubble';
    bubble.setAttribute('aria-hidden', 'true');
    ground.appendChild(bubble);
    const ctx = pet.getContext('2d');
    let shown = '';
    const draw = name => { if (name === shown) return; shown = name; ctx.clearRect(0, 0, pet.width, pet.height); ctx.drawImage(frames[name], 0, 0); };

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const maxX = () => Math.max(8, groundWidth - SIZE - 8);
    const clamp = v => Math.min(maxX(), Math.max(8, v));
    let x = Math.min(40, maxX()), dir = 1, mode = 'idle', until = 0, last = 0, stepAt = 0, step = false, wagAt = 0, wag = false;
    let target = null, lastInput = 0, jumpAt = 0, jumpMs = 450, jumpH = 12, barkUntil = 0, sleeping = false, pointerY = 9999, playing = false;
    const FOLLOW_MS = 12000, SLEEP_MS = 30000;

    const place = (now) => {
        let y = 0;
        if (now - jumpAt < jumpMs) y = -Math.sin(((now - jumpAt) / jumpMs) * Math.PI) * jumpH;
        pet.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) scaleX(' + dir + ')';
        if (now < barkUntil) { bubble.style.transform = 'translate(' + Math.round(x + (dir > 0 ? SIZE - 4 : -26)) + 'px,0)'; }
    };
    const bark = now => {
        jumpAt = now; jumpMs = 450; jumpH = 12; barkUntil = now + 900; lastInput = now; sleeping = false; bubble.classList.remove('zz');
        bubble.textContent = 'woof!'; bubble.classList.add('show');
        setTimeout(() => { if (!sleeping) bubble.classList.remove('show'); }, 900);
    };
    const seek = px => { target = clamp(px - SIZE / 2); lastInput = performance.now(); };

    document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { seek(e.clientX); pointerY = e.clientY; } }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => { target = null; pointerY = 9999; });
    document.addEventListener('pointerdown', e => {
        const r = pet.getBoundingClientRect();
        const onPet = e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 14 && e.clientY <= r.bottom + 4;
        if (onPet && !reduce.matches) bark(performance.now());
        else if (e.pointerType !== 'mouse') seek(e.clientX);
    }, { passive: true });

    const wander = (now, dt) => {
        if (now > until) {
            if (mode === 'walk' || Math.random() < 0.25) { mode = 'idle'; until = now + 1500 + Math.random() * 3500; }
            else { mode = 'walk'; dir = Math.random() < 0.5 ? -1 : 1; until = now + 1500 + Math.random() * 4000; }
        }
        if (mode === 'walk') {
            x += dir * 26 * dt;
            if (x <= 8) { x = 8; dir = 1; } else if (x >= maxX()) { x = maxX(); dir = -1; }
            if (now - stepAt > 170) { stepAt = now; step = !step; }
            draw(step ? 'stepA' : 'stepB');
        } else draw('stand');
    };
    const tick = now => {
        requestAnimationFrame(tick);
        const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
        if (document.hidden || reduce.matches) return;
        const idleFor = now - lastInput;
        playing = target !== null && idleFor < FOLLOW_MS && pointerY >= groundTop - 6 && Math.abs(target - x) < 90;
        if (playing) {
            // Close to the pointer down by the ground: jump at it (higher when it is higher), snap at the top, then go again.
            const petTop = groundBottom - (H + 2) * PX;
            if (Math.abs(target - x) > 6) dir = target > x ? 1 : -1;
            x = clamp(x + (target - x) * Math.min(1, 6 * dt));
            const air = now - jumpAt < jumpMs;
            if (!air && now - jumpAt > jumpMs + 140) {
                jumpAt = now; jumpMs = 520; jumpH = Math.max(12, Math.min(ground.clientHeight - 28, petTop - pointerY + 8));
            }
            const p = (now - jumpAt) / jumpMs;
            draw(air && p > 0.35 && p < 0.7 ? 'chomp' : air ? 'stepA' : 'stand');
        } else if (target !== null && idleFor < FOLLOW_MS) {
            const d = target - x, far = Math.abs(d);
            if (far > 24) {
                dir = d > 0 ? 1 : -1;
                const run = far > 120;
                x = clamp(x + dir * (run ? 200 : 70) * dt);
                if (now - stepAt > (run ? 85 : 160)) { stepAt = now; step = !step; }
                draw(step ? 'stepA' : 'stepB');
            } else {
                if (now - wagAt > 220) { wagAt = now; wag = !wag; }
                draw(wag ? 'sitWag' : 'sit');
            }
        } else if (idleFor > SLEEP_MS) {
            draw('lie');
            if (!sleeping) { sleeping = true; bubble.textContent = 'z z z'; bubble.classList.add('show', 'zz'); barkUntil = Infinity; }
        } else wander(now, dt);
        if (sleeping && (idleFor <= SLEEP_MS)) { sleeping = false; barkUntil = 0; bubble.classList.remove('show', 'zz'); }
        place(now);
    };
    draw('stand'); place(0);
    if (!reduce.matches) { lastInput = performance.now(); requestAnimationFrame(tick); }
})();

// OFFLINE AND INSTANT REPEAT VISITS
// sw.js keeps the site's files on this device, so after the first visit
// pages open straight away, work with no connection, and the site can be
// added to a phone's home screen and run like an app. It's registered
// once the page has finished loading, so it never competes with the
// first visit's own downloads. Browsers or settings that don't allow it
// just carry on without one.
if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
}

// Visitor counter: two public counters on abacus.jasoncameron.dev (free, no
// account). Each visit to the live site adds a view once per tab session, so
// refreshes and back/forward don't count again; a browser's first visit also
// adds a unique visitor ("5,678 total views · 1,234 unique views").
// Anywhere else (local copies, tests, automated browsers) it only reads.
// Fails closed like the rest: the line stays hidden on any error.
const visitCount = document.querySelector('.visit-count');
if (visitCount) {
    const COUNTER = 'https://abacus.jasoncameron.dev';
    const NS = 'xeoul-github-io';
    const live = location.hostname === 'xeoul.github.io' && !navigator.webdriver;
    let seen = false;
    let viewed = false;
    try { seen = localStorage.getItem('visited') === '1'; } catch {}
    try { viewed = sessionStorage.getItem('viewed') === '1'; } catch {}
    const isNew = live && !seen;
    const count = (key, hit) => fetch(`${COUNTER}/${hit ? 'hit' : 'get'}/${NS}/${key}`)
        .then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(d => Number.isFinite(d.value) && d.value >= 0 ? d.value : Promise.reject('no value'));
    Promise.all([count('visitors', isNew), count('views', live && !viewed)]).then(([visitors, views]) => {
        const n = v => v.toLocaleString('en-US');
        visitCount.textContent = `${n(views)} total views · ${n(visitors)} unique views`;
        visitCount.hidden = false;
        if (live) {
            try { localStorage.setItem('visited', '1'); } catch {}
            try { sessionStorage.setItem('viewed', '1'); } catch {}
        }
    }).catch(() => {});
}
