import React, { useState, useEffect } from 'react';
import { Bookmark, Volume2, Square } from 'lucide-react';
import { speak, stopSpeech, isSpeechSynthesisSupported } from '../../services/speechService.js';

export const SeniorMemoriesScreen = ({ profile = {} }) => {
  const [playingId, setPlayingId] = useState(null);
  const personalFacts = profile?.memoryVault?.personalFacts || [];

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const handlePlayVoiceNote = async (id, spokenText) => {
    if (playingId === id) {
      stopSpeech();
      setPlayingId(null);
      return;
    }

    stopSpeech();
    if (!isSpeechSynthesisSupported()) return;

    setPlayingId(id);
    try {
      await speak(spokenText, profile?.primaryLanguage || 'en-US', { rate: 0.9, pitch: 1.0 });
    } catch (err) {
      console.warn('[SeniorMemoriesScreen] Voice note playback note:', err);
    } finally {
      setPlayingId((current) => (current === id ? null : current));
    }
  };

  if (personalFacts.length === 0) {
    return (
      <div className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-4)] shadow-[var(--shadow)] text-center">
        <p className="text-[20px] font-bold text-[var(--text)]">No memories saved yet.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[var(--space-2)] min-w-0">
      {personalFacts.map((fact) => {
        const isPlaying = playingId === fact.id;
        const voiceScript = `${fact.category}. ${fact.text}`;

        return (
          <article
            key={fact.id}
            className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-3)] sm:p-[var(--space-4)] shadow-[var(--shadow)] flex flex-col gap-[var(--space-3)] min-w-0"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[var(--memories-text)] font-bold text-[18px] uppercase tracking-wide">
                <Bookmark className="w-5 h-5 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
                <span className="break-words">{fact.category}</span>
              </div>
              <p className="text-[20px] font-bold text-[var(--text)] mt-2 leading-snug break-words">
                {fact.text}
              </p>
            </div>

            <button
              type="button"
              onClick={() => handlePlayVoiceNote(fact.id, voiceScript)}
              className={`w-full min-h-[56px] px-4 py-3 rounded-2xl font-bold text-[18px] flex items-center justify-center gap-2 transition-transform duration-100 active:scale-[0.97] ${
                isPlaying
                  ? 'bg-[var(--text)] text-white'
                  : 'bg-[var(--memories-strong)] text-white shadow-[var(--shadow)]'
              }`}
            >
              {isPlaying ? (
                <>
                  <Square className="w-5 h-5 fill-current flex-shrink-0" aria-hidden="true" />
                  <span>Stop Voice Note</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-5 h-5 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
                  <span>Play Voice Note</span>
                </>
              )}
            </button>
          </article>
        );
      })}
    </div>
  );
};

export default SeniorMemoriesScreen;
