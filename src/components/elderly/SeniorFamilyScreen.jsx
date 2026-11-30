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
      <div className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-4)] shadow-[var(--shadow)] text-center">
        <p className="text-[20px] font-bold text-[var(--text)]">No family members added yet.</p>
      </div>
    );
  }

  if (selectedPerson) {
    const isPlaying = playingId === selectedPerson.id;
    const voiceScript = `${selectedPerson.name}, your ${selectedPerson.relationship}. ${selectedPerson.note || ''}`.trim();

    return (
      <div className="space-y-[var(--space-3)] min-w-0">
        <button
          type="button"
          onClick={handleBack}
          className="min-h-[56px] px-5 py-3 rounded-full bg-[var(--family-bg)] border-2 border-[var(--family-strong)] text-[var(--family-text)] font-bold text-[18px] flex items-center gap-2.5 transition-transform duration-100 active:scale-[0.97]"
        >
          <ArrowLeft className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <span>Back to Family</span>
        </button>

        <article className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-3)] sm:p-[var(--space-4)] shadow-[var(--shadow)] space-y-[var(--space-3)] min-w-0">
          <div className="flex items-center gap-[var(--space-3)] min-w-0">
            {selectedPerson.photoUrl ? (
              <img
                src={selectedPerson.photoUrl}
                alt={selectedPerson.name}
                className="w-24 h-24 rounded-2xl object-cover border-2 border-[var(--family-bg)] flex-shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-24 h-24 rounded-2xl bg-[var(--family-strong)] text-white flex items-center justify-center text-3xl font-extrabold flex-shrink-0"
              >
                {getInitials(selectedPerson.name)}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <h2 className="text-[24px] font-extrabold text-[var(--text)] break-words">
                {selectedPerson.name}
              </h2>
              <span className="inline-block mt-1.5 px-3 py-1 rounded-full bg-[var(--family-bg)] text-[var(--family-text)] text-[18px] font-bold">
                {selectedPerson.relationship}
              </span>
            </div>
          </div>

          {selectedPerson.note && (
            <p className="text-[18px] sm:text-[20px] text-[var(--text)] font-medium leading-relaxed break-words">
              {selectedPerson.note}
            </p>
          )}

          <button
            type="button"
            onClick={() => handlePlayVoiceNote(selectedPerson.id, voiceScript)}
            className={`w-full min-h-[56px] px-5 py-3 rounded-2xl font-bold text-[20px] flex items-center justify-center gap-2.5 transition-transform duration-100 active:scale-[0.97] ${
              isPlaying
                ? 'bg-[var(--text)] text-white'
                : 'bg-[var(--family-strong)] text-white shadow-[var(--shadow)]'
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
    <div className="flex flex-col gap-[var(--space-2)] min-w-0">
      {familyMembers.map((person) => (
        <button
          key={person.id}
          type="button"
          onClick={() => setSelectedId(person.id)}
          className="w-full min-h-[84px] text-left bg-[var(--card)] active:scale-[0.98] rounded-[var(--radius)] p-[var(--space-3)] sm:p-[var(--space-4)] shadow-[var(--shadow)] flex items-center justify-between gap-[var(--space-2)] transition-transform duration-100 min-w-0"
        >
          <div className="flex items-center gap-[var(--space-3)] min-w-0 flex-1">
            {person.photoUrl ? (
              <img
                src={person.photoUrl}
                alt={person.name}
                className="w-16 h-16 rounded-2xl object-cover border-2 border-[var(--family-bg)] flex-shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-16 h-16 rounded-2xl bg-[var(--family-strong)] text-white flex items-center justify-center text-2xl font-extrabold flex-shrink-0"
              >
                {getInitials(person.name)}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <p className="text-[20px] font-extrabold text-[var(--text)] break-words">
                {person.name}
              </p>
              <p className="text-[18px] font-semibold text-[var(--family-text)] break-words">
                {person.relationship}
              </p>
            </div>
          </div>

          <ChevronRight className="w-7 h-7 text-[var(--family-text)] stroke-[2.5] flex-shrink-0" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
};

export default SeniorFamilyScreen;
