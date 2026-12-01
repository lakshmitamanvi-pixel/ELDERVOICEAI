import React, { useState, useEffect, useRef } from 'react';
import { Bookmark, Volume2, Square, ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { speak, stopSpeech, isSpeechSynthesisSupported } from '../../services/speechService.js';
import { listPhotosByMemory } from '../../services/memoryPhotoService.js';
import { MemoryPhotoFrame } from './MemoryPhotoFrame.jsx';

export const SeniorMemoriesScreen = ({ profile = {} }) => {
  const [playingId, setPlayingId] = useState(null);
  const [selectedMemoryId, setSelectedMemoryId] = useState(null);
  const [photosByMemory, setPhotosByMemory] = useState({});
  const [loadingByMemory, setLoadingByMemory] = useState({});
  const [photoIndex, setPhotoIndex] = useState(0);
  const touchStartXRef = useRef(null);

  const personalFacts = profile?.memoryVault?.personalFacts || [];

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  // Scoped per-memory queries (no full-collection reads, cached per session).
  useEffect(() => {
    let active = true;
    if (personalFacts.length === 0) return;

    const initialLoading = {};
    for (const fact of personalFacts) {
      initialLoading[fact.id] = true;
    }
    setLoadingByMemory(initialLoading);

    Promise.all(
      personalFacts.map(async (fact) => {
        try {
          const list = await listPhotosByMemory(fact.id);
          return [fact.id, list];
        } catch {
          return [fact.id, []];
        }
      })
    ).then((entries) => {
      if (!active) return;
      const map = {};
      const doneLoading = {};
      for (const [id, list] of entries) {
        map[id] = list;
        doneLoading[id] = false;
      }
      setPhotosByMemory(map);
      setLoadingByMemory(doneLoading);
    });

    return () => {
      active = false;
    };
  }, [personalFacts.map((f) => f.id).join('|')]);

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

  const selectedFact = personalFacts.find((f) => f.id === selectedMemoryId) || null;
  if (selectedFact) {
    const photos = photosByMemory[selectedFact.id] || [];
    const currentPhoto = photos[photoIndex] || null;
    const isPlaying = playingId === selectedFact.id;
    const voiceScript = `${selectedFact.category}. ${selectedFact.text}`;

    const handlePrev = () => {
      if (photos.length <= 1) return;
      setPhotoIndex((p) => (p - 1 + photos.length) % photos.length);
    };
    const handleNext = () => {
      if (photos.length <= 1) return;
      setPhotoIndex((p) => (p + 1) % photos.length);
    };

    return (
      <div className="space-y-[var(--space-3)] min-w-0">
        <button
          type="button"
          onClick={() => {
            stopSpeech();
            setPlayingId(null);
            setSelectedMemoryId(null);
            setPhotoIndex(0);
          }}
          className="min-h-[56px] px-5 py-3 rounded-full bg-[var(--memories-bg)] border-2 border-[var(--memories-strong)] text-[var(--memories-text)] font-bold text-[18px] flex items-center gap-2.5 transition-transform duration-100 active:scale-[0.97]"
        >
          <ArrowLeft className="w-6 h-6 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <span>Back to Memories</span>
        </button>

        <article className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-3)] sm:p-[var(--space-4)] shadow-[var(--shadow)] space-y-[var(--space-3)] min-w-0">
          {currentPhoto && (
            <div
              className="space-y-[var(--space-2)] min-w-0"
              onTouchStart={(e) => {
                touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (touchStartXRef.current === null || photos.length <= 1) return;
                const endX = e.changedTouches?.[0]?.clientX;
                if (typeof endX !== 'number') return;
                const delta = endX - touchStartXRef.current;
                touchStartXRef.current = null;
                if (Math.abs(delta) >= 40) {
                  if (delta < 0) handleNext();
                  else handlePrev();
                }
              }}
            >
              <MemoryPhotoFrame
                src={currentPhoto.data_url}
                alt={currentPhoto.caption || `Photo for ${selectedFact.category}`}
                className="w-full max-h-[50dvh] object-contain rounded-[var(--radius)] mx-auto"
                fallbackLabel="Photo unavailable"
              />

              {(currentPhoto.caption || currentPhoto.taken_year) && (
                <p className="text-[20px] font-bold text-[var(--text)] leading-snug break-words">
                  {currentPhoto.caption}
                  {currentPhoto.taken_year ? (
                    <span className="text-[var(--memories-text)] font-semibold">
                      {currentPhoto.caption ? ` (${currentPhoto.taken_year})` : currentPhoto.taken_year}
                    </span>
                  ) : null}
                </p>
              )}

              {photos.length > 1 && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous photo"
                    className="min-h-[56px] min-w-[56px] px-4 rounded-2xl bg-[var(--memories-bg)] text-[var(--memories-text)] font-bold text-[18px] flex items-center justify-center gap-1 active:scale-[0.97]"
                  >
                    <ChevronLeft className="w-7 h-7 stroke-[2.5]" aria-hidden="true" />
                    <span>Prev</span>
                  </button>

                  <span className="text-[18px] font-bold text-[var(--text)]">
                    {photoIndex + 1} of {photos.length}
                  </span>

                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Next photo"
                    className="min-h-[56px] min-w-[56px] px-4 rounded-2xl bg-[var(--memories-bg)] text-[var(--memories-text)] font-bold text-[18px] flex items-center justify-center gap-1 active:scale-[0.97]"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-7 h-7 stroke-[2.5]" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[var(--memories-text)] font-bold text-[18px] uppercase tracking-wide">
              <Bookmark className="w-5 h-5 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
              <span className="break-words">{selectedFact.category}</span>
            </div>
            <p className="text-[22px] font-bold text-[var(--text)] mt-2 leading-snug break-words">
              {selectedFact.text}
            </p>
          </div>

          <button
            type="button"
            onClick={() => handlePlayVoiceNote(selectedFact.id, voiceScript)}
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
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[var(--space-2)] min-w-0">
      {personalFacts.map((fact) => {
        const isPlaying = playingId === fact.id;
        const voiceScript = `${fact.category}. ${fact.text}`;
        const factPhotos = photosByMemory[fact.id] || [];
        const thumbPhoto = factPhotos[0] || null;
        const isLoadingThumb = Boolean(loadingByMemory[fact.id]);

        return (
          <article
            key={fact.id}
            className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-3)] sm:p-[var(--space-4)] shadow-[var(--shadow)] flex flex-col gap-[var(--space-3)] min-w-0"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedMemoryId(fact.id);
                setPhotoIndex(0);
              }}
              className="w-full text-left flex items-start gap-[var(--space-3)] min-w-0 active:scale-[0.99] transition-transform duration-100"
            >
              {isLoadingThumb ? (
                <div
                  aria-hidden="true"
                  className="w-20 h-20 rounded-2xl bg-[var(--bg)] animate-pulse flex-shrink-0"
                />
              ) : thumbPhoto ? (
                <MemoryPhotoFrame
                  src={thumbPhoto.data_url}
                  alt={thumbPhoto.caption || `Photo for ${fact.category}`}
                  compact
                  className="w-20 h-20 rounded-2xl object-cover"
                  containerClassName="flex-shrink-0 rounded-2xl"
                />
              ) : null}

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[var(--memories-text)] font-bold text-[18px] uppercase tracking-wide">
                  <Bookmark className="w-5 h-5 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
                  <span className="break-words">{fact.category}</span>
                </div>
                <p className="text-[20px] font-bold text-[var(--text)] mt-2 leading-snug break-words">
                  {fact.text}
                </p>
                {factPhotos.length > 0 && (
                  <p className="text-[16px] font-semibold text-[var(--memories-text)] mt-1">
                    Tap to view {factPhotos.length === 1 ? 'photo' : `${factPhotos.length} photos`}
                  </p>
                )}
              </div>
            </button>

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
