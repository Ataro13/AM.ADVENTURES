import { useEffect, useRef, useState } from 'react';

/**
 * Presentational dialogue player (Phase 06): renders the current line with
 * a typewriter effect (speed from the line node) and the player's choices.
 * Hosts own the dialogue executor; this component only displays state and
 * reports `advance` / `choose` intents. Clicking the box completes the
 * typing first, then advances. `durationMs` (when set) auto-advances.
 */

export interface DialoguePlayerLine {
  /** Speaker display name (character name or "Narrator"). */
  characterName: string;
  /** Portrait image data URL, or null for the initials avatar. */
  portrait: string | null;
  /** Optional avatar background color for the initials fallback. */
  color?: string;
  /** Emotion label (free text, shown as a small badge). */
  emotion?: string;
  text: string;
  /** Typewriter speed in characters/second; 0 = instant. */
  textSpeed: number;
  /** Auto-advance after typing completes; null = wait for click. */
  durationMs: number | null;
}

export interface DialoguePlayerChoice {
  id: string;
  text: string;
  enabled: boolean;
}

export interface DialoguePlayerProps {
  line: DialoguePlayerLine | null;
  choices: DialoguePlayerChoice[] | null;
  onAdvance(): void;
  onChoose(optionId: string): void;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
}

export function DialoguePlayer({ line, choices, onAdvance, onChoose }: DialoguePlayerProps) {
  const [shown, setShown] = useState(0);
  const advanceRef = useRef(onAdvance);
  advanceRef.current = onAdvance;

  const text = line?.text ?? '';
  const speed = line?.textSpeed ?? 0;
  const durationMs = line?.durationMs ?? null;

  // Typewriter: reset on new line, reveal characters at `speed` chars/sec.
  useEffect(() => {
    setShown(speed === 0 ? text.length : 0);
    if (speed === 0 || text.length === 0) return;
    const intervalMs = Math.max(8, Math.round(1000 / speed));
    const timer = window.setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          window.clearInterval(timer);
          return n;
        }
        return Math.min(text.length, n + 1);
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [text, speed]);

  const typingDone = shown >= text.length;

  // Auto-advance once typing finished and the line's duration elapsed.
  useEffect(() => {
    if (!typingDone || durationMs === null || choices) return;
    const timer = window.setTimeout(() => advanceRef.current(), durationMs);
    return () => window.clearTimeout(timer);
  }, [typingDone, durationMs, choices, text]);

  if (!line && !choices) return null;

  const handleBoxClick = () => {
    if (choices) return;
    if (!typingDone) {
      setShown(text.length);
      return;
    }
    onAdvance();
  };

  return (
    <div
      className="am-dialogue"
      role="dialog"
      aria-label="Dialogue"
      onClick={handleBoxClick}
      data-testid="dialogue-player"
    >
      {line ? (
        <div className="am-dialogue__line-row">
          {line.portrait ? (
            <img className="am-dialogue__portrait" src={line.portrait} alt={line.characterName} />
          ) : (
            <div
              className="am-dialogue__avatar"
              style={line.color ? { backgroundColor: line.color } : undefined}
              aria-hidden="true"
            >
              {initials(line.characterName)}
            </div>
          )}
          <div className="am-dialogue__body">
            <div className="am-dialogue__speaker">
              <span className="am-dialogue__name">{line.characterName}</span>
              {line.emotion ? <span className="am-dialogue__emotion">{line.emotion}</span> : null}
            </div>
            <p className="am-dialogue__text">
              {text.slice(0, shown)}
              {!typingDone ? <span className="am-dialogue__caret">▌</span> : null}
            </p>
          </div>
          {!choices && typingDone ? <span className="am-dialogue__continue">▼</span> : null}
        </div>
      ) : null}
      {choices ? (
        <div className="am-dialogue__choices">
          {choices.map((choice, index) => (
            <button
              key={choice.id}
              type="button"
              className="am-dialogue__choice"
              disabled={!choice.enabled}
              onClick={(event) => {
                event.stopPropagation();
                if (choice.enabled) onChoose(choice.id);
              }}
            >
              <span className="am-dialogue__choice-index">{index + 1}.</span>
              <span className="am-dialogue__choice-text">{choice.text}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
