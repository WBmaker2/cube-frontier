/**
 * Browser Back inside the app. Leaving the main menu pushes one history entry; Back then runs the current
 * handler (menus: return to the main menu; in a game: open the pause card) instead of leaving the site.
 */
let handler: (() => void) | null = null;
let installed = false;

function install(win: Window) {
  if (installed) return;
  installed = true;
  win.addEventListener('popstate', () => {
    const h = handler;
    if (!h) return;
    h();
  });
}

/** Call when a screen other than the main menu opens. `onBack` runs when the browser's Back is pressed. */
export function navEnter(onBack: () => void, win: Window = window) {
  install(win);
  if (!win.history.state?.cf) win.history.pushState({ cf: 1 }, '');
  handler = () => { handler = null; onBack(); };
}

/** In a game, Back opens the pause card and stays in the app (the entry is pushed again). */
export function navStay(onBack: () => void, win: Window = window) {
  install(win);
  if (!win.history.state?.cf) win.history.pushState({ cf: 1 }, '');
  handler = () => { win.history.pushState({ cf: 1 }, ''); onBack(); };
}

/** Back on the main menu leaves the site as usual. */
export function navHome() { handler = null; }
