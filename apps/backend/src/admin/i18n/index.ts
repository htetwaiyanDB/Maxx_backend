import en from "./json/en.json"

/**
 * Translation overrides of the dashboard's built-in strings.
 *
 * The admin deep-merges these resources over the core translations, so only the
 * keys that change need to be listed here (see `deepMerge` in
 * `@medusajs/dashboard`'s `dashboard-app`). `enGB` mirrors `en` because the
 * dashboard ships a separate British English bundle.
 */
export default {
  en: {
    translation: en,
  },
  enGB: {
    translation: en,
  },
}