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
      <div className="bg-white border-3 border-elderBlue-200 rounded-3xl p-6 text-center">
        <p className="text-xl font-bold text-elderBlue-950">No memories saved yet.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {personalFacts.map((fact) => {
        const isPlaying = playingId === fact.id;
        const voiceScript = `${fact.category}. ${fact.text}`;

        return (
          <article
            key={fact.id}
            className="bg-white border-3 border-elderBlue-200 rounded-3xl p-5 shadow-sm flex flex-col gap-4 min-w-0"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-elderBlue-700 font-bold text-lg uppercase tracking-wide">
                <Bookmark className="w-5 h-5 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
                <span className="break-words">{fact.category}</span>
              </div>
              <p className="text-xl font-bold text-elderBlue-950 mt-2 leading-snug break-words">
                {fact.text}
              </p>
            </div>

            <button
              type="button"
              onClick={() => handlePlayVoiceNote(fact.id, voiceScript)}
              className={`w-full min-h-[56px] px-4 py-3 rounded-2xl font-bold text-lg flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-4 ${
                isPlaying
                  ? 'bg-crimsonAlert-700 hover:bg-crimsonAlert-800 text-white focus-visible:ring-crimsonAlert-300'
                  : 'bg-emeraldSuccess-700 hover:bg-emeraldSuccess-800 text-white focus-visible:ring-emeraldSuccess-300'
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
