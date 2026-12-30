import { type ReactNode } from "react";
import { motion } from "motion/react";
import { UsersRound } from "lucide-react";
import { OpponentBadge, type OpponentBadgeProps } from "./OpponentBadge";
import { t } from "../i18n";


interface TableLayoutProps {
  /** Łączna liczba osób przy stole (1–4; 1 = solo w Memory) */
  playerCount: 1 | 2 | 3 | 4;
  /** Miejsce lokalnego gracza (przy Wi-Fi może być inne niż 0) */
  humanSeat: number;
  /** Plakietki przeciwników (0–3 elementy; 0 = solo) */
  opponents: OpponentBadgeProps[];
  /** Gra-specyficzne centrum (stos odkryty / talon / draw pile) */
  center: ReactNode;
  /** Ręka gracza */
  hand: ReactNode;
  /** Plakietka gracza (dolna) */
  humanSeatNode: ReactNode;
  /** Opcjonalny panel akcji pozycjonowany względem stołu */
  actions?: ReactNode;
  /** Opcjonalny status (atut, cel rozdania) w górnym pasku stołu */
  status?: ReactNode;
  /** Zawartość renderowana wewnątrz stołu (np. rząd akcji przy plakietce) */
  children?: ReactNode;
  /** CSS klasa dla .game-table (np. "unified tysiac-table") */
  tableClassName?: string;
  /** Etykieta w lewym dolnym rogu (domyślnie „TWOJE KARTY”) */
  bottomLeftLabel?: string;
}

export function TableLayout({
  playerCount: _playerCount,
  humanSeat: _humanSeat,
  opponents,
  center,
  hand,
  humanSeatNode,
  actions,
  status,
  children,
  tableClassName = "",
  bottomLeftLabel = t("TWOJE KARTY"),
}: TableLayoutProps) {
  const opponentCount = opponents.length as 0 | 1 | 2 | 3;

  // Oblicz pozycje przeciwników na podstawie SPEC
  const opponentPositions = getOpponentPositions(opponentCount);

  return (
    <motion.div
      className={`game-table unified ${tableClassName}`}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.65 }}
    >
      <div className="table-texture" />
      <div className="table-ring" />
      <div className="table-ring inner-ring" />
      <div className="table-hud">
        <span>
          <UsersRound size={13} />
           {t("STÓŁ")} </span>
        {status && <div className="table-hud-status">{status}</div>}
      </div>

      {/* Opponent Zone — pozycjonowane absolutnie wg SPEC */}
      <div
        className="opponent-zone"
        aria-hidden={opponents.some((opponent) => opponent.onSelect) ? undefined : true}
      >
        {opponents.map((opponent, index) => {
          const pos = opponentPositions[index];
          return (
            <div
              key={opponent.seat}
              className="opponent-badge-wrapper"
              style={{
                top: pos.top,
                left: pos.left,
                transform: pos.transform,
              } as React.CSSProperties}
            >
              <OpponentBadge {...opponent} variant={pos.variant} />
            </div>
          );
        })}
      </div>

      {/* Centrum stołu (stos/draw pile) */}
      <div className="table-center">{center}</div>

      {/* Watermark nazwy gry */}
      <div className="table-watermark" aria-hidden="true">
        {tableClassName.includes("wilki") ? (
          <>{t("wilki")}<span>.</span></>
        ) : (
          <>
            {tableClassName.includes("kropki") && <>{t("kropki")}<span>.</span></>}
            {tableClassName.includes("chinczyk") && <>{t("chińczyk")}<span>.</span></>}
            {tableClassName.includes("kapitan") && <>{t("kapitan")}<span>.</span></>}
            {tableClassName.includes("pan") && <>{t("pan")}<span>.</span></>}
            {tableClassName.includes("tysiac") && <>{t("tysiąc")}<span>.</span></>}
            {tableClassName.includes("kierki") && <>{t("kierki")}<span>.</span></>}
            {tableClassName.includes("memory") && <>{t("memory")}<span>.</span></>}
            {tableClassName.includes("connect") && <>{t("connect")}<span>.</span></>}
            {tableClassName.includes("kolko") && <>{t("kółko")}<span>.</span></>}
            {tableClassName.includes("warcaby") && <>{t("warcaby")}<span>.</span></>}
          </>
        )}
        <small>{t("KARTY 1000")}</small>
      </div>

      {/* Ręka gracza — neutralny wrapper, kliki przechodzą do .human-hand wewnątrz */}
      <div className="table-hand">{hand}</div>

      {/* Plakietka gracza (dolna) — neutralny wrapper, kliki przechodzą do .human-seat wewnątrz */}
      <div className="table-seat">{humanSeatNode}</div>

      {/* Zawartość stołu, np. rząd akcji zakotwiczony nad plakietką */}
      {children}

      {/* Opcjonalny panel akcji — pozycjonowany względem stołu */}
      {actions}

      {/* Etykiety dolne */}
      <div className="table-bottom-left">{bottomLeftLabel}</div>
      <div className="table-bottom-right">
        {tableClassName.includes("wilki")
          ? t("WILKI I OWCA")
          : tableClassName.includes("kropki")
            ? "KROPKI"
            : tableClassName.includes("chinczyk")
              ? t("CHIŃCZYK")
            : tableClassName.includes("kapitan")
              ? t("KAPITAN")
            : tableClassName.includes("pan")
          ? "PAN"
          : tableClassName.includes("kierki")
            ? "KIERKI"
            : tableClassName.includes("memory")
              ? "MEMORY"
              : tableClassName.includes("connect")
                ? "CONNECT"
                : tableClassName.includes("kolko")
                  ? t("KÓŁKO")
                  : tableClassName.includes("warcaby")
                    ? "WARCABY"
                    : t("TYSIĄC")}
      </div>
    </motion.div>
  );
}

/** Zwraca pozycje (top, left, transform, variant) dla 0–3 przeciwników wg SPEC v1.1 */
function getOpponentPositions(
  count: 0 | 1 | 2 | 3,
): Array<{ top: string; left: string; transform?: string; variant?: "standard" | "compact" }> {
  switch (count) {
    case 0:
      // Solo (Memory): brak plakietek przeciwników.
      return [];
    case 1:
      // 2 gracze: 1 przeciwnik na środku u góry
      return [{ top: "42px", left: "50%", transform: "translateX(-50%)" }];
    case 2:
      // 3 gracze: 2 przeciwnicy po bokach górnego pierścienia
      return [
        { top: "42px", left: "25%", transform: "translateX(-50%)" },
        { top: "42px", left: "75%", transform: "translateX(-50%)" },
      ];
    case 3:
      // 4 gracze: trójkąt — góra + boki niżej (z compact variant dla mniejszych plakietek)
      return [
        { top: "42px", left: "50%", transform: "translateX(-50%)", variant: "compact" },
        { top: "25%", left: "22%", transform: "translateX(-50%)", variant: "compact" },
        { top: "25%", left: "78%", transform: "translateX(-50%)", variant: "compact" },
      ];
  }
}