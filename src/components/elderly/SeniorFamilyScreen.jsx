import React, { useState, useEffect } from 'react';
import { ArrowLeft, Volume2, Square, ChevronRight } from 'lucide-react';
import { speak, stopSpeech, isSpeechSynthesisSupported } from '../../services/speechService.js';

const getInitials = (name = '') => {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || '?';
};

export const SeniorFamilyScreen = ({ profile = {} }) => {
  const [selectedId, setSelectedId] = useState(null);
  const [playingId, setPlayingId] = useState(null);
  const familyMembers = profile?.memoryVault?.familyMembers || [];

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const selectedPerson = familyMembers.find((p) => p.id === selectedId) || null;

  const handleBack = () => {
    stopSpeech();
    setPlayingId(null);
    setSelectedId(null);
  };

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
      console.warn('[SeniorFamilyScreen] Voice note playback note:', err);
    } finally {
      setPlayingId((current) => (current === id ? null : current));
    }
  };

  if (familyMembers.length === 0) {
    return (
      <div className="bg-white border-3 border-elderBlue-200 rounded-3xl p-6 text-center">
        <p className="text-xl font-bold text-elderBlue-950">No family members added yet.</p>
      </div>
    );
  }

  if (selectedPerson) {
    const isPlaying = playingId === selectedPerson.id;
    const voiceScript = `${selectedPerson.name}, your ${selectedPerson.relationship}. ${selectedPerson.note || ''}`.trim();

    return (
      <div className="space-y-4 min-w-0">
        <button
          type="button"
          onClick={handleBack}
          className="min-h-[56px] px-5 py-3 rounded-2xl bg-elderBlue-100 hover:bg-elderBlue-200 border-2 border-elderBlue-300 text-elderBlue-950 font-bold text-lg flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-elderBlue-400"
        >
          <ArrowLeft className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <span>Back to Family</span>
        </button>

        <article className="bg-white border-3 border-elderBlue-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-5 min-w-0">
          <div className="flex items-center gap-4 min-w-0">
            {selectedPerson.photoUrl ? (
              <img
                src={selectedPerson.photoUrl}
                alt={selectedPerson.name}
                className="w-24 h-24 rounded-2xl object-cover border-3 border-elderBlue-200 flex-shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-24 h-24 rounded-2xl bg-elderBlue-800 text-warmWhite flex items-center justify-center text-3xl font-extrabold border-3 border-elderBlue-900 flex-shrink-0"
              >
                {getInitials(selectedPerson.name)}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <h2 className="text-2xl font-extrabold text-elderBlue-950 break-words">
                {selectedPerson.name}
              </h2>
              <span className="inline-block mt-1.5 px-3 py-1 rounded-full bg-elderBlue-100 text-elderBlue-900 text-lg font-bold">
                {selectedPerson.relationship}
              </span>
            </div>
          </div>

          {selectedPerson.note && (
            <p className="text-lg sm:text-xl text-elderBlue-900 font-medium leading-relaxed break-words">
              {selectedPerson.note}
            </p>
          )}

          <button
            type="button"
            onClick={() => handlePlayVoiceNote(selectedPerson.id, voiceScript)}
            className={`w-full min-h-[56px] px-5 py-3 rounded-2xl font-bold text-xl flex items-center justify-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-4 ${
              isPlaying
                ? 'bg-crimsonAlert-700 hover:bg-crimsonAlert-800 text-white focus-visible:ring-crimsonAlert-300'
                : 'bg-elderBlue-800 hover:bg-elderBlue-900 text-warmWhite focus-visible:ring-elderBlue-300'
            }`}
          >
            {isPlaying ? (
              <>
                <Square className="w-6 h-6 fill-current flex-shrink-0" aria-hidden="true" />
                <span>Stop Voice Note</span>
              </>
            ) : (
              <>
                <Volume2 className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
                <span>Play Voice Note</span>
              </>
            )}
          </button>
        </article>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 min-w-0">
      {familyMembers.map((person) => (
        <button
          key={person.id}
          type="button"
          onClick={() => setSelectedId(person.id)}
          className="w-full min-h-[84px] text-left bg-white hover:bg-elderBlue-50 active:scale-[0.99] border-3 border-elderBlue-200 rounded-3xl p-4 shadow-sm flex items-center justify-between gap-3 transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-elderBlue-400 min-w-0"
        >
          <div className="flex items-center gap-4 min-w-0 flex-1">
            {person.photoUrl ? (
              <img
                src={person.photoUrl}
                alt={person.name}
                className="w-16 h-16 rounded-2xl object-cover border-2 border-elderBlue-200 flex-shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-16 h-16 rounded-2xl bg-elderBlue-800 text-warmWhite flex items-center justify-center text-2xl font-extrabold flex-shrink-0"
              >
                {getInitials(person.name)}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <p className="text-xl font-extrabold text-elderBlue-950 break-words">
                {person.name}
              </p>
              <p className="text-lg font-semibold text-elderBlue-700 break-words">
                {person.relationship}
              </p>
            </div>
          </div>

          <ChevronRight className="w-7 h-7 text-elderBlue-700 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
};

export default SeniorFamilyScreen;
