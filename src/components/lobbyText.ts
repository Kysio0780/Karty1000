import { t } from "../i18n";

/** Odmiana „osoba połączona" dla przycisku statusu saloniku (SPEC 15). */
export function connectedLabel(count: number): string {
  if (count === 1) return t("1 osoba połączona");
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
    return t("{count} osoby połączone", { count });
  }
  return t("{count} osób połączonych", { count });
}

/** Odmiana „wiadomości" dla licznika nieprzeczytanych w saloniku. */
export function unreadLabel(count: number): string {
  if (count <= 0) return "";
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (count === 1) return t("1 nowa wiadomość");
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
    return t("{count} nowe wiadomości", { count });
  }
  return t("{count} nowych wiadomości", { count });
}
