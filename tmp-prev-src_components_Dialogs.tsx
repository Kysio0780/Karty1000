import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bomb,
  Check,
  Crown,
  RotateCcw,
  Ruler,
  Volume2,
  Zap,
  Trophy,
} from "lucide-react";
import {
  CARD_POINTS,
  MELD_POINTS,
  RANK_NAMES,
  SUIT_NAMES,
  type GameState,
  type Rank,
  type Suit,
} from "../game";
import type { Settings, Stats } from "../storage";
import Modal from "./Modal";
import SuitIcon from "./SuitIcon";
import { PlayingCard } from "./Cards";

export type DialogKind =
  | "rules"
  | "stats"
  | "settings"
  | "newGame"
  | "history"
  | "round"
  | "lastTrick"
  | "bomb"
  | null;

export default function Dialogs({
  kind,
  game,
  stats,
  settings,
  onClose,
  onSettings,
  onNewGame,
  onRequestNewGame,
  onNextRound,
  onBomb,
  playerName = "",
}: {
  kind: DialogKind;
  game: GameState;
  stats: Stats;
  settings: Settings;
  onClose: () => void;
  onSettings: (settings: Settings) => void;
  onNewGame: (playerName?: string) => void;
  onRequestNewGame: () => void;
  onNextRound: () => void;
  onBomb: () => void;
  playerName?: string;
}) {
  const [rulesTab, setRulesTab] = useState<"game" | "points">("game");
  const [nameInput, setNameInput] = useState(playerName);
  const [nameError, setNameError] = useState(false);

  function startNewGame() {
    const name = nameInput.trim();
    if (!name) {
      setNameError(true);
      return;
    }
    onNewGame(name);
  }

  if (!kind) return null;
  if (kind === "rules")
    return (
      <Modal
        title="Dobrze znać zasady."
        subtitle="Trzech graczy, 24 karty i jeden cel: tysiąc punktów."
        onClose={onClose}
        wide
      >
        <div className="dialog-tabs">
          <button
            className={rulesTab === "game" ? "active" : ""}
            onClick={() => setRulesTab("game")}
          >
            Jak grać
          </button>
          <button
            className={rulesTab === "points" ? "active" : ""}
            onClick={() => setRulesTab("points")}
          >
            Karty i punktacja
          </button>
        </div>
        {rulesTab === "game" ? (
          <div className="rules-list">
            <section>
              <span>01</span>
              <div>
                <h3>Zacznij od licytacji</h3>
                <p>
                  Każdy dostaje 7 kart, a 3 trafiają do musika. Pierwszy gracz
                  obowiązkowo licytuje 100. Podbijaj o wielokrotność 10 lub
                  pasuj. Po pasie nie wracasz do licytacji. Powyżej 120 możesz
                  licytować tylko z meldunkiem, do 120 plus wartość swoich par
                  (maks. 360).
                </p>
              </div>
            </section>
            <section>
              <span>02</span>
              <div>
                <h3>Weź musik i ustal kontrakt</h3>
                <p>
                  Zwycięzca bierze 3 odkryte karty z musika, oddaje po jednej
                  karcie przeciwnikom i deklaruje ostateczną stawkę, nie niższą
                  od wylicytowanej. Wszyscy mają po 8 kart.
                </p>
              </div>
            </section>
            <section>
              <span>03</span>
              <div>
                <h3>Zbieraj lewy i melduj</h3>
                <p>
                  Grający rozpoczyna. Musisz dołożyć do koloru i przebić, jeśli
                  możesz. Bez koloru zagraj atu, jeśli je masz; przebij wyższym
                  atutem, jeśli to możliwe. W pozostałych sytuacjach wybierz
                  dowolną kartę. Zwycięzca lewy wychodzi do następnej.
                </p>
                <p>
                  Król i dama w tym samym kolorze to meldunek. Gdy rozpoczynasz
                  lewę jedną z tych kart, gra automatycznie dolicza meldunek i
                  ustawia nowy kolor atutowy.
                </p>
              </div>
            </section>
            <section>
              <span>04</span>
              <div>
                <h3>Dotrzymaj słowa</h3>
                <p>
                  Zdobędziesz tyle punktów, ile zadeklarujesz? Kontrakt dodajemy
                  do wyniku. Jeśli nie, odejmujemy go. Pozostali dostają zdobyte
                  punkty zaokrąglone do dziesiątek (5 w górę). Od 800 punktów
                  zdobywasz kolejne tylko jako grający. Wygrywa pierwszy gracz z
                  co najmniej 1000 punktów.
                </p>
              </div>
            </section>
            <p className="rules-footnote">
              Grający może rzucić bombę przed pierwszym ruchem: pierwsza
              bomba w partii jest bez konsekwencji, każda kolejna kosztuje
              go zadeklarowaną stawkę. Bez ponownego rozdawania. Przy
              jednoczesnym przekroczeniu 1000 pierwszeństwo ma grający, a
              następnie najwyższy wynik.
            </p>
          </div>
        ) : (
          <div className="points-guide">
            <h3>Siła kart, od najwyższej</h3>
            <div className="rank-values">
              {(["A", "10", "K", "Q", "J", "9"] as Rank[]).map((rank) => (
                <div key={rank}>
                  <strong>{rank}</strong>
                  <span>{RANK_NAMES[rank]}</span>
                  <b>{CARD_POINTS[rank]} pkt</b>
                </div>
              ))}
            </div>
            <h3>Meldunki</h3>
            <p className="muted-text">
              Król + dama. Jeden kolor. Dodatkowe punkty.
            </p>
            <div className="meld-values">
              {(["hearts", "diamonds", "clubs", "spades"] as Suit[]).map(
                (suit) => (
                  <div key={suit}>
                    <SuitIcon
                      suit={suit}
                      size={28}
                      className={
                        suit === "hearts" || suit === "diamonds"
                          ? "red-suit"
                          : ""
                      }
                    />
                    <span>{SUIT_NAMES[suit]}</span>
                    <strong>
                      {MELD_POINTS[suit]} <small>pkt</small>
                    </strong>
                  </div>
                ),
              )}
            </div>
            <p className="rules-footnote">
              Wszystkie karty w talii są warte łącznie 120 punktów. Nowy
              meldunek zastępuje poprzedni atut.
            </p>
          </div>
        )}
        <button className="button button-green modal-primary" onClick={onClose}>
          Wszystko jasne. Do gry <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "settings")
    return (
      <Modal
        title="Graj po swojemu."
        subtitle="Drobne ustawienia, większa przyjemność z gry."
        onClose={onClose}
      >
        <div className="setting-row">
          <div className="setting-label">
            <Volume2 size={20} />
            <div>
              <h3>Dźwięki gry</h3>
              <p>Subtelny dźwięk przy Twoich ruchach</p>
            </div>
          </div>
          <button
            className={`toggle ${settings.sound ? "on" : ""}`}
            role="switch"
            aria-checked={settings.sound}
            aria-label="Dźwięki gry"
            onClick={() => onSettings({ ...settings, sound: !settings.sound })}
          >
            <span />
          </button>
        </div>
        <div className="setting-row vertical">
          <div className="setting-label">
            <Zap size={20} />
            <div>
              <h3>Tempo przeciwników</h3>
              <p>Dopasuj czas na zastanowienie</p>
            </div>
          </div>
          <div className="speed-options">
            {(
              [
                ["slow", "Spokojne"],
                ["normal", "Klasyczne"],
                ["fast", "Szybkie"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                onClick={() => onSettings({ ...settings, speed: value })}
                className={settings.speed === value ? "selected" : ""}
              >
                {label}
                {settings.speed === value && <Check size={14} />}
              </button>
            ))}
          </div>
        </div>
        <div className="setting-row vertical">
          <div className="setting-label">
            <Ruler size={20} />
            <div>
              <h3>Wielkość kart</h3>
              <p>Rozmiar Twoich kart na stole</p>
            </div>
            <span className="slider-value">
              {Math.round(settings.cardScale * 100)}%
            </span>
          </div>
          <input
            type="range"
            className="card-scale-slider"
            min={0.8}
            max={1.2}
            step={0.05}
            value={settings.cardScale}
            aria-label="Wielkość kart"
            onChange={(event) =>
              onSettings({
                ...settings,
                cardScale: Number(event.target.value),
              })
            }
          />
        </div>
        <p className="settings-note">
          Ustawienia i stan stolika zapisujemy tylko w Twojej przeglądarce.
          Otwarte okno wstrzymuje ruchy przeciwników.
        </p>
        <button className="button button-green modal-primary" onClick={onClose}>
          Wracam do stolika <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "newGame")
    return (
      <Modal
        title="Nowe karty, nowa historia."
        subtitle="Rozpocząć nową grę? Bieżący stolik i wyniki zostaną wyzerowane. Twoje statystyki pozostaną zapisane."
        onClose={onClose}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            startNewGame();
          }}
        >
          <div className="new-game-art">
            <SuitIcon suit="spades" size={34} />
            <SuitIcon suit="hearts" size={34} />
            <SuitIcon suit="clubs" size={34} />
            <SuitIcon suit="diamonds" size={34} />
          </div>
          <div className="name-input-row">
            <label htmlFor="player-name" className="name-input-label">
              Twoje imię
            </label>
            <input
              id="player-name"
              type="text"
              maxLength={24}
              value={nameInput}
              onChange={(event) => {
                setNameInput(event.target.value);
                setNameError(false);
              }}
              className="name-input"
              placeholder="np. Jan"
              autoFocus
              required
              aria-invalid={nameError}
              aria-describedby={nameError ? "player-name-error" : undefined}
            />
            {nameError && (
              <p id="player-name-error" className="name-input-error" role="alert">
                Wpisz swoje imię, aby rozpocząć grę.
              </p>
            )}
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={onClose}
            >
              Zostaję przy stoliku
            </button>
            <button type="submit" className="button button-green">
              Nowa gra <RotateCcw size={16} />
            </button>
          </div>
        </form>
      </Modal>
    );
  if (kind === "stats")
    return (
      <Modal
        title="Każde rozdanie się liczy."
        subtitle="Twoja historia przy tym stoliku, zapisana lokalnie."
        onClose={onClose}
      >
        <div className="stats-overview">
          <div>
            <Trophy size={24} />
            <strong>{stats.wins}</strong>
            <span>Wygrane gry</span>
          </div>
          <div>
            <Crown size={24} />
            <strong>{stats.best}</strong>
            <span>Najlepszy wynik</span>
          </div>
        </div>
        <div className="stat-line">
          <span>Ukończone gry</span>
          <strong>{stats.games}</strong>
        </div>
        <div className="stat-line">
          <span>Rozegrane rozdania</span>
          <strong>{stats.rounds}</strong>
        </div>
        <div className="stat-line">
          <span>Skuteczność</span>
          <strong>
            {stats.games ? Math.round((stats.wins / stats.games) * 100) : 0}%
          </strong>
        </div>
        {!stats.rounds && (
          <p className="settings-note">
            Pierwsze rozdanie przed Tobą. Spokojnie, każdy mistrz od czegoś
            zaczyna.
          </p>
        )}
        <button className="button button-green modal-primary" onClick={onClose}>
          Gramy dalej <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "history")
    return (
      <Modal
        title="Tak to się rozegrało."
        subtitle="Ostatnie 100 wydarzeń z Twojej gry. Najnowsze na górze."
        onClose={onClose}
      >
        <div className="full-history">
          {[...game.log].reverse().map((event) => (
            <div key={event.id} className={`history-item event-${event.kind}`}>
              <span className="history-bullet" />
              <div>
                <small>ROZDANIE {event.round}</small>
                <p>{event.text}</p>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    );
  if (kind === "bomb")
    return (
      <Modal
        title="Rzucić bombę?"
        subtitle="Zrezygnujesz z rozdania, zanim zagrasz pierwszą kartę."
        onClose={onClose}
      >
        <p className="settings-note">
          {game.bombsUsed === 0
            ? "To pierwsza bomba w tej partii: rozdanie kończy się bez punktów dla nikogo."
            : `To kolejna bomba w tej partii: kara -${game.bid} pkt dla Ciebie. Przeciwnicy dostają 0 pkt.`}
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={onClose}
          >
            Zostaję przy kontrakcie
          </button>
          <button type="button" className="button button-gold" onClick={onBomb}>
            Rzucam bombę <Bomb size={16} />
          </button>
        </div>
      </Modal>
    );
  if (kind === "lastTrick")
    return (
      <Modal
        title="Ostatnia lewa."
        subtitle="Takie karty pojawiły się na stole w poprzedniej lewie."
        onClose={onClose}
      >
        <div className="last-trick-cards">
          {game.lastTrick.map((play) => (
            <div key={play.card.id}>
              <PlayingCard card={play.card} />
              <span>{game.playerNames[play.player]}</span>
            </div>
          ))}
        </div>
        <button className="button button-green modal-primary" onClick={onClose}>
          Wracam do gry <ArrowRight size={16} />
        </button>
      </Modal>
    );
  if (kind === "round" && game.result) {
    const over = game.phase === "gameOver";
    const bombed = game.result.bombed === true;
    const bombPenalty = bombed ? game.result.changes[game.bidder] : 0;
    return (
      <Modal
        title={
          over
            ? game.winner === 0
              ? "Ten tysiąc należy do Ciebie."
              : `${game.playerNames[game.winner!]} wygrywa tę partię.`
            : bombed
              ? "Rozdanie przerwane bombą."
              : game.result.fulfilled
                ? "Słowo się rzekło. I udało!"
                : "Nie każde rozdanie jest nasze."
        }
        subtitle={
          over
            ? "Dziękujemy za dobrą grę. Masz ochotę na rewanż?"
            : bombed
              ? bombPenalty < 0
                ? `Rozdanie ${game.round} zakończone bombą: ${game.playerNames[game.bidder]} kara ${bombPenalty} pkt, przeciwnicy 0 pkt.`
                : `Rozdanie ${game.round} zakończone bombą: bez punktów dla nikogo.`
              : `Rozdanie ${game.round} zakończone. ${game.playerNames[game.bidder]}: ${game.result.points[game.bidder]} z zadeklarowanych ${game.bid} punktów.`
        }
        onClose={onClose}
      >
        <div
          className={`round-result-icon ${game.result.fulfilled ? "" : "unsuccessful"}`}
        >
          {over ? (
            <Crown size={30} />
          ) : game.result.fulfilled ? (
            <Check size={30} />
          ) : (
            <RotateCcw size={30} />
          )}
        </div>
        <div className="round-table">
          <div className="round-table-head">
            <span>Gracz</span>
            <span>W rozdaniu</span>
            <span>Zmiana</span>
            <span>Wynik</span>
          </div>
          {game.playerNames.map((name, player) => (
            <div
              className={`round-table-row ${player === 0 ? "your-result" : ""}`}
              key={name}
            >
              <strong>
                {name}
                {player === game.bidder && (
                  <span className="bidder-marker" title="Grający">
                    <Crown size={12} />
                  </span>
                )}
              </strong>
              <span>{game.result!.points[player]}</span>
              <span
                className={
                  game.result!.changes[player] < 0 ? "negative" : "positive"
                }
              >
                {game.result!.changes[player] > 0 ? "+" : ""}
                {game.result!.changes[player]}
              </span>
              <strong>{game.scores[player]}</strong>
            </div>
          ))}
        </div>
        <button
          className="button button-green modal-primary"
          onClick={over ? onRequestNewGame : onNextRound}
        >
          {over ? "Zagrajmy jeszcze raz" : "Następne rozdanie"}
          <ArrowUpRight size={17} />
        </button>
      </Modal>
    );
  }
  return null;
}
