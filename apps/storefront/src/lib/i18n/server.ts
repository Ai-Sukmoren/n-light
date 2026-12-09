import { cookies } from "next/headers";
import { dict } from "./dict";
import { asLang, asTheme, LANG_COOKIE, THEME_COOKIE, type Lang } from "./shared";

/** The visitor's language (Thai unless they chose English). Reading it makes the page render per request. */
export async function getLang(): Promise<Lang> {
  return asLang((await cookies()).get(LANG_COOKIE)?.value);
}

export async function getT() {
  const lang = await getLang();
  return { lang, t: dict[lang] };
}

/** An explicit light/dark choice, or undefined to follow the device. */
export async function getTheme() {
  return asTheme((await cookies()).get(THEME_COOKIE)?.value);
}
