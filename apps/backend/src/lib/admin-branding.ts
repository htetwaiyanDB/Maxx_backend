/**
 * Minimal shape of the Vite plugin used here. Vite's own types are ESM-only,
 * which cannot be imported from this CommonJS module.
 */
type AdminVitePlugin = {
  name: string
  transformIndexHtml: (html: string) => string
}

/**
 * Branding of the admin dashboard: the red palette and the logo of the
 * storefront, applied to the dashboard as a whole.
 *
 * Medusa's accent colour is a set of `@medusajs/ui` CSS custom properties and
 * the store block at the top of the sidebar renders the store's initial in a
 * plain `Avatar`; the login screen additionally hardcodes "Medusa" as the
 * document title and renders Medusa's logo. None of it is exposed by Medusa's
 * admin extension APIs, but all of it is reachable from the `index.html` the
 * admin bundler generates through Vite, so a `transformIndexHtml` plugin is the
 * supported way to change it without forking `@medusajs/dashboard`.
 *
 * Everything below therefore keys on the dashboard's own markup, except the
 * rules for the login screen, which are gated on the `data-maxx-login`
 * attribute that `BRANDING_SCRIPT` puts on `<html>` while that route is
 * rendered.
 */
export const ADMIN_BRAND_NAME = "Maxx Moto"

/** Attribute `BRANDING_SCRIPT` puts on `<html>` on the login route. */
const LOGIN_ATTRIBUTE = "data-maxx-login"

/** Prefix of the rules that must apply to the login page only. */
const LOGIN = `html[${LOGIN_ATTRIBUTE}]`

/**
 * Palette of the storefront (`maxx-motocycle-frontend/src/styles.css`), so the
 * login page is coloured like the shop.
 */
const RED = "#e50914"
const RED_HOVER = "#bd0812"
const RED_DEEP = "#a50710"
const RED_X = "#ed1018"
const RED_TINT = "#fff1f1"
const RED_TINT_HOVER = "#ffe4e4"
const RED_ON_DARK = "#ff4d55"
const INK = "#050505"

/** Font the storefront draws its wordmark with. */
const WORDMARK_FONT = "Arial Black,Arial,Helvetica,sans-serif"

/**
 * The storefront's logo: white "MAX" and red "X" on the black tile, underlined
 * by a white speed line and finished with the red "///" accent.
 */
const LOGO_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 168 52" width="168" height="52">' +
  `<rect width="168" height="52" rx="10" fill="${INK}"/>` +
  '<text x="84" y="35" text-anchor="middle" letter-spacing="-2"' +
  ` font-family="${WORDMARK_FONT}" font-size="27" font-weight="900" font-style="italic">` +
  `<tspan fill="#FFFFFF">MAX</tspan><tspan fill="${RED_X}">X</tspan></text>` +
  '<path d="M36 41.4 130 38.6 130 40.9 36 43.7Z" fill="#FFFFFF"/>' +
  '<text x="122" y="48.4" text-anchor="middle" letter-spacing=".6"' +
  ` font-family="${WORDMARK_FONT}" font-size="7" font-weight="900" font-style="italic"` +
  ` fill="${RED}">///</text>` +
  "</svg>"

/** Square mark for the favicon, where the full wordmark would be illegible. */
const FAVICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">' +
  `<rect width="32" height="32" rx="7" fill="${INK}"/>` +
  '<text x="12.4" y="23" text-anchor="middle" letter-spacing="-1"' +
  ` font-family="${WORDMARK_FONT}" font-size="18" font-weight="900" font-style="italic"` +
  ' fill="#FFFFFF">M</text>' +
  '<text x="23.6" y="23" text-anchor="middle"' +
  ` font-family="${WORDMARK_FONT}" font-size="18" font-weight="900" font-style="italic"` +
  ` fill="${RED_X}">X</text>` +
  '<path d="M5 26.5 24 25.5 24.2 26.8 5.2 27.8Z" fill="#FFFFFF"/>' +
  "</svg>"

const dataUri = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`

const LOGO = dataUri(LOGO_SVG)
const FAVICON = dataUri(FAVICON_SVG)

/**
 * The square mark, which is what the sidebar has room for: its header is a
 * single 24px tile next to the store name.
 */
const MARK = FAVICON

/**
 * The dashboard's accent colour is a set of `@medusajs/ui` CSS custom
 * properties, declared on `:root` for the light theme and on `.dark` /
 * `[data-mode="dark"]` for the dark one. The selectors below carry `html` next
 * to `:root` (and to the theme marker), which outranks both of those blocks
 * whatever the stylesheet order, so the palette also wins over the styles Vite
 * injects while the dashboard loads. The shadow tokens carry the accent colour
 * as literal values, so they are redeclared as well.
 *
 * The logo and the mark are declared here too, so the login page and the
 * sidebar can paint them even though their rules are scoped differently.
 */
const ACCENT_CSS = `
  html:root {
    --maxx-logo: url("${LOGO}");
    --maxx-mark: url("${MARK}");
    --maxx-nav-icon: #667085;
    --maxx-nav-active: ${RED_DEEP};
    --maxx-nav-focus: ${RED};
    --bg-interactive: ${RED};
    --fg-interactive: ${RED};
    --fg-interactive-hover: ${RED_HOVER};
    --border-interactive: ${RED};
    --bg-highlight: ${RED_TINT};
    --bg-highlight-hover: ${RED_TINT_HOVER};
    --borders-interactive-with-active: 0px 0px 0px 4px ${RED}33, 0px 0px 0px 1px ${RED};
    --borders-interactive-with-focus: 0px 1px 2px 0px #7f050d80, 0px 0px 0px 1px ${RED_HOVER}, 0px 0px 0px 2px #FFFFFF, 0px 0px 0px 4px ${RED}99;
    --borders-interactive-with-shadow: 0px 1px 2px 0px #7f050d80, 0px 0px 0px 1px ${RED};
    --details-contrast-on-bg-interactive: 0px 1px 2px 0px #7f050d99;
    --buttons-inverted: 0px 0.75px 0px 0px #ffffff33 inset, 0px 1px 2px 0px #00000066, 0px 0px 0px 1px ${RED_DEEP};
    --buttons-inverted-focus: 0px 0.75px 0px 0px #ffffff33 inset, 0px 1px 2px 0px #00000066, 0px 0px 0px 1px ${RED_DEEP}, 0px 0px 0px 2px #FFFFFF, 0px 0px 0px 4px ${RED}99;
  }

  html.dark:root,
  html[data-mode="dark"]:root {
    --maxx-nav-icon: #aeb6c3;
    --maxx-nav-active: #ff9aa0;
    --maxx-nav-focus: #ff9aa0;
    --bg-interactive: ${RED_ON_DARK};
    --fg-interactive: #ff6b72;
    --fg-interactive-hover: #ff9aa0;
    --border-interactive: ${RED_ON_DARK};
    --bg-highlight: #3d0d11;
    --bg-highlight-hover: #55131a;
    --borders-interactive-with-active: 0px 0px 0px 1px ${RED_ON_DARK}, 0px 0px 0px 4px ${RED_ON_DARK}40;
    --borders-interactive-with-focus: 0px -1px 2px 0px ${RED_ON_DARK}80, 0px 0px 0px 1px ${RED_ON_DARK}, 0px 0px 0px 2px #18181b, 0px 0px 0px 4px ${RED_ON_DARK}cc;
    --borders-interactive-with-shadow: 0px -1px 2px 0px ${RED_ON_DARK}80, 0px 0px 0px 1px ${RED_ON_DARK};
    --details-contrast-on-bg-interactive: 0px 1px 2px 0px #7f050d99;
    --buttons-inverted: 0px -1px 0px 0px #ffffff1f, 0px 0px 0px 1px #ffffff1a, 0px 0px 0px 1px ${RED_DEEP}, 0px 0px 1px 1.5px #0000003d, 0px 2px 2px 0px #0000003d;
    --buttons-inverted-focus: 0px -1px 0px 0px #ffffff1f, 0px 0px 0px 1px #ffffff1f, 0px 0px 0px 1px ${RED_DEEP}, 0px 0px 0px 2px #18181b, 0px 0px 0px 4px ${RED_ON_DARK}cc;
  }
`

/**
 * Buttons carry the accent: the "inverted" surfaces are the primary buttons
 * ("Save", "Create", "Sign in") and the "neutral" ones the secondary buttons
 * and icon buttons, so both are painted with the storefront's red and its
 * hover/pressed shades.
 *
 * Only elements that actually are buttons are matched, because the same neutral
 * class also paints the logo tiles, and only enabled ones, so the dashboard's
 * disabled styling stays intact.
 */
const BUTTON_CSS = `
  :is(button, a).bg-ui-button-inverted:not(:disabled),
  :is(button, a).bg-ui-button-neutral:not(:disabled) {
    background-color: ${RED} !important;
    color: #FFFFFF !important;
  }

  :is(button, a).bg-ui-button-inverted:not(:disabled):hover,
  :is(button, a).bg-ui-button-neutral:not(:disabled):hover {
    background-color: ${RED_HOVER} !important;
  }

  :is(button, a).bg-ui-button-inverted:not(:disabled):active,
  :is(button, a).bg-ui-button-neutral:not(:disabled):active {
    background-color: ${RED_DEEP} !important;
  }
`

/**
 * The sidebar is headed by the store switcher, which shows the store's initial
 * in an `Avatar` (the store block of `main-layout`), and the aside is the only
 * `aside` in the dashboard. The initial is repainted as the square mark: the
 * avatar tile gets the mark as its background and its letter is made
 * transparent, so the block still opens the store menu.
 */
const SIDEBAR_LOGO_CSS = `
  aside div.sticky.top-0 button[aria-haspopup="menu"] > span:first-child {
    background-color: transparent !important;
    background-image: var(--maxx-mark) !important;
    background-position: center !important;
    background-repeat: no-repeat !important;
    background-size: contain !important;
    box-shadow: none !important;
    border-radius: 6px !important;
  }

  aside div.sticky.top-0 button[aria-haspopup="menu"] > span:first-child > span {
    background-color: transparent !important;
    color: transparent !important;
  }
`

/**
 * The dashboard marks an active NavLink with `bg-ui-bg-base`. Keep idle links
 * neutral, give the current page one clear accent, and preserve a visible focus
 * ring for keyboard users. Nested links use a dot to show their hierarchy.
 */
const NAV_CSS = `
  aside nav a {
    min-height: 36px;
    padding-top: 5px;
    padding-bottom: 5px;
    transition: background-color 160ms ease, color 160ms ease;
  }

  aside nav ul li {
    height: auto;
    min-height: 30px;
  }

  aside nav ul a {
    min-height: 30px;
    padding-top: 4px;
    padding-bottom: 4px;
  }

  aside nav a > div > svg {
    color: var(--maxx-nav-icon) !important;
    transition: color 150ms ease;
  }

  aside nav a:not(.bg-ui-bg-base):hover {
    background-color: var(--bg-subtle-hover) !important;
    color: var(--fg-base) !important;
  }

  aside nav a:not(.bg-ui-bg-base):hover > div > svg {
    color: var(--maxx-nav-active) !important;
  }

  aside a.bg-ui-bg-base {
    background-color: var(--bg-highlight) !important;
    color: var(--maxx-nav-active) !important;
    box-shadow: none !important;
    position: relative !important;
  }

  aside a.bg-ui-bg-base:hover {
    background-color: var(--bg-highlight-hover) !important;
  }

  aside a.bg-ui-bg-base > div > svg {
    color: var(--maxx-nav-active) !important;
  }

  aside nav a.bg-ui-bg-base::before {
    content: "" !important;
    position: absolute !important;
    top: 7px !important;
    bottom: 7px !important;
    left: 0 !important;
    width: 3px !important;
    border-radius: 3px !important;
    background-color: var(--maxx-nav-active) !important;
  }

  aside nav ul a.bg-ui-bg-base::before {
    top: 50% !important;
    bottom: auto !important;
    left: 18px !important;
    width: 5px !important;
    height: 5px !important;
    border-radius: 50% !important;
    transform: translateY(-50%);
  }

  aside a:focus-visible {
    box-shadow: 0 0 0 2px var(--maxx-nav-focus) !important;
  }

  aside div[class~="py-3"][class~="px-3"][class~="gap-y-2"] {
    border-top: 1px solid var(--border-base);
  }

  @media (prefers-reduced-motion: reduce) {
    aside nav a,
    aside nav a > div > svg {
      transition: none !important;
    }
  }
`

/**
 * The login screen renders Medusa's logo through `AvatarBox`, which has no
 * extension point. Its SVG is the only one in the dashboard with this `viewBox`
 * value, so it can be hidden and replaced by the wordmark painted in the box it
 * leaves behind.
 *
 * The rules rely on `:has()`, which is why they are behind a `@supports` guard:
 * a browser without `:has()` then keeps the original logo instead of ending up
 * with an empty box.
 */
const LOGIN_LOGO_CSS = `
  @supports selector(:has(*)) {
    ${LOGIN} svg[viewBox="0 0 400 400"] {
      display: none !important;
    }

    ${LOGIN} div:has(> div > svg[viewBox="0 0 400 400"]) {
      width: 168px !important;
      height: 52px !important;
      border-radius: 10px !important;
      background-color: transparent !important;
      background-image: var(--maxx-logo) !important;
      background-position: center !important;
      background-repeat: no-repeat !important;
      background-size: contain !important;
      box-shadow: none !important;
    }

    /* The box paints a gradient over its content. */
    ${LOGIN} div:has(> div > svg[viewBox="0 0 400 400"])::after {
      background-image: none !important;
    }

    /* The logo sits in an inner tile that would cover the wordmark, so that
       tile is cleared. */
    ${LOGIN} div:has(> div > svg[viewBox="0 0 400 400"]) > div {
      background: none !important;
    }
  }
`

/**
 * Medusa's route create/edit forms use FocusModal, whose default `inset-2`
 * makes the dialog nearly fill the viewport. Keep its header, footer, and
 * built-in scrolling while giving those forms a centered window. Many core
 * forms have a 720px-wide inner layout, so the window needs room around it.
 * The selector skips custom-sized dialogs and stacked modal overrides.
 */
const FORM_MODAL_CSS = `
  html body [role="dialog"].inset-2:not([class*="inset-x-"]) {
    inset: 0;
    margin: auto;
    width: min(960px, calc(100vw - 32px));
    height: min(640px, calc(100dvh - 32px));
    max-width: calc(100vw - 32px);
    max-height: calc(100dvh - 32px);
  }

  html body [role="dialog"].inset-2:not([class*="inset-x-"]):has([class*="grid-cols-[1fr_560px]"]) {
    width: min(1120px, calc(100vw - 32px));
  }

  html body [role="dialog"].inset-2 [class~="items-center"][class~="py-16"]:not([class*="px-"]) {
    padding-block: 32px;
    padding-inline: 24px;
  }

  @media (max-width: 640px) {
    html body [role="dialog"].inset-2:not([class*="inset-x-"]) {
      width: calc(100vw - 16px);
      height: calc(100dvh - 16px);
      max-width: calc(100vw - 16px);
      max-height: calc(100dvh - 16px);
    }

    html body [role="dialog"].inset-2 [class~="items-center"][class~="py-16"]:not([class*="px-"]) {
      padding-block: 16px;
      padding-inline: 16px;
    }
  }
`

const BRANDING_CSS =
  ACCENT_CSS + BUTTON_CSS + SIDEBAR_LOGO_CSS + NAV_CSS + LOGIN_LOGO_CSS + FORM_MODAL_CSS

/** Title the dashboard itself falls back to (see `use-document-title`). */
const FALLBACK_TITLE = "Medusa"

/**
 * Runs in the browser before the dashboard mounts and on every later DOM
 * change: marks `<html>` with `data-maxx-login` while the login route is
 * rendered (which is what the login styles key on) and drops the " - Medusa"
 * suffix from the tab title there. The dashboard mounts as a SPA, so route
 * changes are watched instead of handled once.
 */
const BRANDING_SCRIPT = `
  (function () {
    var brand = ${JSON.stringify(ADMIN_BRAND_NAME)};
    var fallback = ${JSON.stringify(FALLBACK_TITLE)};
    var attribute = ${JSON.stringify(LOGIN_ATTRIBUTE)};
    var root = document.documentElement;

    var isLogin = function () {
      var path = window.location.pathname.replace(new RegExp("/+$"), "");
      return path.slice(-6) === "/login";
    };

    var apply = function () {
      if (!isLogin()) {
        root.removeAttribute(attribute);
        return;
      }

      root.setAttribute(attribute, "");

      var title = document.title;
      if (!title || title === fallback) {
        document.title = brand;
        return;
      }

      var suffix = " - " + fallback;
      if (title.slice(-suffix.length) === suffix) {
        document.title = title.slice(0, -suffix.length);
      }
    };

    // Attribute changes are not observed, so the marker set above does not
    // re-enter this callback; the title is idempotent once it is fixed.
    new MutationObserver(apply).observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    // The router navigates through the history API, which is not observable;
    // wrapping it keeps the marker in sync even when a navigation does not
    // touch the DOM synchronously.
    var wrap = function (name) {
      var original = window.history[name];
      window.history[name] = function () {
        var result = original.apply(window.history, arguments);
        apply();
        return result;
      };
    };

    wrap("pushState");
    wrap("replaceState");
    window.addEventListener("popstate", apply);
    document.addEventListener("DOMContentLoaded", apply);
    apply();
  })()
`

export function adminBrandingPlugin(): AdminVitePlugin {
  return {
    name: "maxx:admin-branding",
    transformIndexHtml(html) {
      const withFavicon = html.replace(
        /<link rel="icon"[^>]*>/,
        `<link rel="icon" href="${FAVICON}" />`
      )

      // The dashboard ships without a `<title>` element and only fills
      // `document.title` once it has mounted, which leaves the tab blank until
      // then. The fallback keeps the stock "Medusa" title; the script above
      // brands it on the login page.
      const head = [
        `<style>${BRANDING_CSS}</style>`,
        ...(withFavicon.includes("<title")
          ? []
          : [`<title>${FALLBACK_TITLE}</title>`]),
        `<script>${BRANDING_SCRIPT}</script>`,
        "</head>",
      ].join("\n  ")

      return withFavicon.replace("</head>", head)
    },
  }
}

/**
 * `admin.vite` hook of `medusa-config.ts`: keeps the bundler's own Vite config
 * and appends the branding plugin.
 */
export function adminBrandingViteConfig<T extends { plugins?: unknown[] }>(
  config: T
): T {
  const plugins = [...(config.plugins ?? []), adminBrandingPlugin()]

  return { ...config, plugins } as T
}
