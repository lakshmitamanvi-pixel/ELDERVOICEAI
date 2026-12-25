import React, { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import { Mic, MicOff, Volume2, VolumeX, Sparkles, Globe, Send, AlertCircle, MessageSquare } from 'lucide-react';
import {
  startListening,
  stopListening,
  speak,
  stopSpeech,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  getFallbackDetails,
  subscribeFallback,
  submitManualInput,
  TTSPipeline,
  normalizeLocale,
} from '../../services/speechService.js';
import { handleVoice, LatencyLogger, FILLER_TIMEOUT_MS } from '../../services/geminiService.js';
import { sendEmergencyEmailAlert } from '../../services/email.js';
import { logActivityEvent, logSosTriggered } from '../../services/loggingService.js';
import { SUPPORTED_LANGUAGES, getTranslation } from '../../utils/multilingual.js';
import { matchVoiceNavigationIntent, matchPhotoVoiceIntent } from '../../utils/seniorNavigation.js';
import { detectLanguageFromText } from '../../utils/keywordRouter.js';

const INTENT_TO_PANEL = Object.freeze({
  open_medicines: 'medicines',
  open_memories: 'memories',
});

export const SeniorVoiceAssistant = forwardRef(({ onAssistantResponse, onListeningChange, onInputFocusChange, onProcessingChange, onRoutineDone, onNavigate, familyMembers = [] }, ref) => {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [aiResponse, setAiResponse] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [speechEnabled, setSpeechEnabled] = useState(true);
  const [selectedLanguage, setSelectedLanguage] = useState('en-US');
  const [fallbackInfo, setFallbackInfo] = useState(() => getFallbackDetails());
  const [manualInputText, setManualInputText] = useState('');
  const pipelineRef = useRef(null);

  useEffect(() => {
    onListeningChange?.(isListening);
  }, [isListening, onListeningChange]);

  useEffect(() => {
    onProcessingChange?.(isProcessing);
  }, [isProcessing, onProcessingChange]);

  // Subscribe to speech service fallback notifications
  useEffect(() => {
    const unsubscribe = subscribeFallback((details) => {
      setFallbackInfo(details);
    });

    return () => {
      if (pipelineRef.current) {
        pipelineRef.current.cancel();
      }
      stopSpeech();
      stopListening();
      unsubscribe();
    };
  }, []);

  const handleProcessVoiceInput = async (spokenText, inputMode = 'voice') => {
    if (!spokenText || spokenText.trim().length === 0) return;

    logActivityEvent(inputMode === 'chat' ? 'chat' : 'voice_query');

    // Cancel any ongoing audio output
    if (pipelineRef.current) {
      pipelineRef.current.cancel();
    }
    stopSpeech();

    const photoMatch = onNavigate ? matchPhotoVoiceIntent(spokenText, familyMembers) : null;
    if (photoMatch) {
      setTranscript(spokenText);
      setAiResponse(photoMatch.spokenConfirmation);
      if (speechEnabled && isSpeechSynthesisSupported()) {
        speak(photoMatch.spokenConfirmation, selectedLanguage, { rate: 0.9, pitch: 1.0 }).catch(() => {});
      }
      if (photoMatch.screen) {
        onNavigate(photoMatch.screen, { personId: photoMatch.personId || null });
      }
      return;
    }

    const navMatch = onNavigate ? matchVoiceNavigationIntent(spokenText) : null;
    if (navMatch && navMatch.screen !== 'medicines' && navMatch.screen !== 'memories') {
      setTranscript(spokenText);
      setAiResponse(navMatch.spokenConfirmation);
      if (speechEnabled && isSpeechSynthesisSupported()) {
        speak(navMatch.spokenConfirmation, selectedLanguage, { rate: 0.9, pitch: 1.0 }).catch(() => {});
      }
      onNavigate(navMatch.screen);
      return;
    }

    const logger = new LatencyLogger(spokenText);
    setIsProcessing(true);
    setTranscript(spokenText);
    setAiResponse('');

    const ttsPipeline = new TTSPipeline(selectedLanguage, {
      rate: 0.9,
      pitch: 1.0,
      onFirstAudio: () => {
        logger.markTTSFirstAudio();
      },
      onEnd: () => {
        logger.markTTSDone();
        logger.printSummary();
      },
    });
    pipelineRef.current = ttsPipeline;

    // Pre-cache canned filler ("One moment, please...") if no token within 1.5s
    let firstTokenReceived = false;
    const fillerTimer = setTimeout(() => {
      if (!firstTokenReceived && speechEnabled && isSpeechSynthesisSupported()) {
        const fillerText = getTranslation('thinkingFiller', selectedLanguage) || 'One moment, please...';
        speak(fillerText, selectedLanguage, { rate: 0.9, pitch: 1.0 });
      }
    }, FILLER_TIMEOUT_MS);

    try {
      const { intent, language: detectedLanguage, reply, fastPath, error: voiceError } = await handleVoice(spokenText, {
        lang: selectedLanguage,
        logger,
        onToken: (token, accumulated) => {
          setAiResponse(accumulated);
        },
        onFirstToken: () => {
          firstTokenReceived = true;
          clearTimeout(fillerTimer);
          setIsProcessing(false);
        },
        onSentence: (sentence, sentenceLang) => {
          if (speechEnabled && isSpeechSynthesisSupported()) {
            const ttsLocale = normalizeLocale(sentenceLang || detectedLanguage || selectedLanguage);
            ttsPipeline.lang = ttsLocale;
            ttsPipeline.enqueue(sentence);
          }
        },
      });

      if (voiceError) {
        const errStatus = voiceError?.status || voiceError?.statusCode || 'UNKNOWN_STATUS';
        const errMsg = voiceError?.message || String(voiceError);
        console.error(
          `[SeniorVoiceAssistant] Voice generation fallback activated - Status: ${errStatus}, Message: ${errMsg}`,
          voiceError
        );
      }

      clearTimeout(fillerTimer);
      setAiResponse(reply);

      if (onAssistantResponse) {
        onAssistantResponse({ prompt: spokenText, response: reply, intent });
      }

      // Panel navigation depends ONLY on "intent" enum, never on "reply" text
      if (onNavigate && INTENT_TO_PANEL[intent]) {
        onNavigate(INTENT_TO_PANEL[intent]);
      }

      // Contextual UI actions triggered off classified intent
      if (intent === 'emergency' || intent === 'open_sos') {
        const sosButton = document.querySelector('button[aria-label*="Emergency"]');
        const sosSection = document.getElementById('emergency-heading');
        const target = sosButton || sosSection;
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target.classList.add('ring-8', 'ring-crimsonAlert-400', 'animate-pulse');
          setTimeout(() => {
            target.classList.remove('ring-8', 'ring-crimsonAlert-400', 'animate-pulse');
          }, 3500);
        }

        // Keep SOS path working: dispatch email alert to caregiver
        logSosTriggered({ source: 'voice' });
        sendEmergencyEmailAlert({
          seniorName: 'Eleanor Vance',
          emergencyType: 'Voice SOS Intent: ' + spokenText,
          location: 'Home Console - Living Room',
          customNote: 'Senior stated: "' + spokenText + '". Assistant replied: "' + reply + '"',
        }).catch((alertErr) => {
          console.warn('[SeniorVoiceAssistant] Caregiver alert dispatch note:', alertErr);
        });
      } else if (intent === 'medication' || intent === 'query_medicines') {
        const medSection = document.getElementById('medications-heading');
        if (medSection) {
          medSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
          medSection.classList.add('ring-4', 'ring-emeraldSuccess-400');
          setTimeout(() => {
            medSection.classList.remove('ring-4', 'ring-emeraldSuccess-400');
          }, 3500);
        }
      } else if (intent === 'routine_done') {
        onRoutineDone?.();
      }

      // If speech is disabled or synthesis not supported, mark done
      if (!speechEnabled || !isSpeechSynthesisSupported()) {
        logger.markTTSDone();
        logger.printSummary();
      }
    } catch (error) {
      clearTimeout(fillerTimer);
      if (pipelineRef.current) pipelineRef.current.cancel();
      console.error('Error generating AI voice response:', error);
      const fallback = 'I am listening. Please speak again whenever you are ready.';
      setAiResponse(fallback);
      if (speechEnabled && isSpeechSynthesisSupported()) {
        const fallbackLocale = normalizeLocale(detectLanguageFromText(spokenText, selectedLanguage));
        await speak(fallback, fallbackLocale, { rate: 0.9, pitch: 1.0 });
      }
      logger.printSummary();
    } finally {
      setIsProcessing(false);
      setInterimTranscript('');
    }
  };

  const toggleListening = () => {
    if (isListening) {
      stopListening();
      setIsListening(false);
      return;
    }

    if (pipelineRef.current) {
      pipelineRef.current.cancel();
    }
    stopSpeech();
    setTranscript('');
    setInterimTranscript('');

    const startResult = startListening(
      selectedLanguage,
      async (result) => {
        setTranscript(result.transcript);
        setInterimTranscript(result.interimTranscript);

        if (result.isFinal && result.transcript.trim().length > 0) {
          await handleProcessVoiceInput(result.transcript, 'voice');
        }
      },
      (state, details) => {
        if (state === 'listening') {
          setIsListening(true);
        } else if (state === 'idle') {
          setIsListening(false);
        } else if (state === 'error' || state === 'unsupported') {
          setIsListening(false);
        }
      },
      (fallbackData) => {
        setFallbackInfo(fallbackData);
      }
    );

    if (!startResult.success) {
      setIsListening(false);
    }
  };

  useImperativeHandle(ref, () => ({
    toggleListening,
  }));

  const handleManualSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!manualInputText.trim() || isProcessing) return;

    const query = manualInputText.trim();
    setManualInputText('');
    await submitManualInput(query, (text) => handleProcessVoiceInput(text, 'chat'));
  };

  const handleQuickPrompt = async (promptText) => {
    if (isProcessing) return;
    await submitManualInput(promptText, (text) => handleProcessVoiceInput(text, 'chat'));
  };

  const toggleSpeechAudio = () => {
    const nextState = !speechEnabled;
    setSpeechEnabled(nextState);
    if (!nextState) {
      if (pipelineRef.current) {
        pipelineRef.current.cancel();
      }
      stopSpeech();
    }
  };

  const isSttAvailable = isSpeechRecognitionSupported() && !fallbackInfo.active;

  return (
    <div className="flex flex-col gap-[var(--space-2)] min-w-0">
      {/* Top Controls: Language and Speech Output */}
      <div className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-3)] sm:p-[var(--space-4)] shadow-[var(--shadow)] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-[var(--space-2)] min-w-0">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0 w-full sm:w-auto">
          <Globe className="w-6 h-6 text-[var(--talk-text)] stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <label htmlFor="language-select" className="text-[18px] font-bold text-[var(--text)]">
            Language:
          </label>
          <select
            id="language-select"
            value={selectedLanguage}
            onChange={(e) => {
              setSelectedLanguage(e.target.value);
              if (isListening) {
                stopListening();
              }
            }}
            className="w-full sm:w-auto min-w-0 max-w-full min-h-[56px] px-3 sm:px-4 py-2 bg-[var(--bg)] text-[var(--text)] font-bold text-[18px] border-2 border-[var(--talk-bg)] rounded-2xl cursor-pointer"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.flag} {lang.native} ({lang.label})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={toggleSpeechAudio}
          aria-label={speechEnabled ? 'Mute AI voice responses' : 'Unmute AI voice responses'}
          className="w-full sm:w-auto min-h-[56px] px-4 sm:px-5 py-3 rounded-2xl border-2 border-[var(--talk-bg)] font-bold text-[18px] flex items-center justify-center gap-2.5 bg-[var(--talk-bg)] text-[var(--talk-text)] transition-transform duration-100 active:scale-[0.97]"
        >
          {speechEnabled ? (
            <>
              <Volume2 className="w-6 h-6 text-[var(--talk-strong)] stroke-[2.5] flex-shrink-0" aria-hidden="true" />
              <span>Voice Readout: On</span>
            </>
          ) : (
            <>
              <VolumeX className="w-6 h-6 text-[var(--text-muted)] stroke-[2.5] flex-shrink-0" aria-hidden="true" />
              <span>Voice Readout: Off</span>
            </>
          )}
        </button>
      </div>

      {/* Main Voice Activation Button */}
      <div className="bg-[var(--card)] rounded-[var(--radius)] p-[var(--space-3)] sm:p-[var(--space-4)] shadow-[var(--shadow)] flex flex-col items-center justify-center text-center">
        <button
          type="button"
          onClick={toggleListening}
          aria-label={isListening ? 'Stop listening' : 'Start speaking with assistant'}
          className={`relative w-full sm:w-auto sm:min-w-[300px] max-w-full min-h-[80px] sm:min-h-[96px] px-6 sm:px-10 py-5 rounded-full font-bold text-[22px] flex items-center justify-center gap-3 shadow-[var(--shadow)] transition-transform duration-100 active:scale-[0.97] ${
            isListening
              ? 'bg-[var(--talk-text)] text-white ring-4 ring-[var(--talk-bg)]'
              : 'bg-[var(--talk-strong)] text-white'
          }`}
        >
          {isListening ? (
            <>
              <Mic className="w-9 h-9 stroke-[3] text-white flex-shrink-0" aria-hidden="true" />
              <span>{getTranslation('listening', selectedLanguage)}</span>
            </>
          ) : (
            <>
              <Mic className="w-9 h-9 stroke-[2.5] text-white flex-shrink-0" aria-hidden="true" />
              <span>{getTranslation('pressToSpeak', selectedLanguage)}</span>
            </>
          )}
        </button>

        <p className="mt-3 text-[18px] text-[var(--text-muted)] font-medium">
          Tap the big button above and speak naturally in your normal voice.
        </p>
      </div>

      {/* Fallback Notice Banner if STT is unavailable or errored */}
      {fallbackInfo.active && (
        <div className="p-[var(--space-3)] rounded-[var(--radius)] bg-[var(--family-bg)] text-[var(--family-text)] shadow-[var(--shadow)] flex items-start gap-3">
          <AlertCircle className="w-7 h-7 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[18px] font-bold">Voice Input Fallback Active</p>
            <p className="text-[18px] mt-1">
              {fallbackInfo.message || 'Microphone access is unavailable. You can use the manual text controls below.'}
            </p>
          </div>
        </div>
      )}

      {/* Spoken Text Display (Senior Bubble - Light Blue) */}
      {(transcript || interimTranscript) && (
        <div className="p-[var(--space-3)] sm:p-[var(--space-4)] rounded-[var(--radius)] bg-[var(--talk-bg)] text-[var(--talk-text)] shadow-[var(--shadow)] min-w-0">
          <p className="text-[18px] font-bold uppercase tracking-wider">
            {isListening ? 'Listening (Speaking...)' : 'You Said:'}
          </p>
          <p className="text-[20px] sm:text-[22px] font-bold mt-1 break-words">
            "{transcript || interimTranscript}"
          </p>
        </div>
      )}

      {/* Assistant Response Display (Assistant Bubble - White) */}
      <div className="p-[var(--space-3)] sm:p-[var(--space-4)] rounded-[var(--radius)] bg-[var(--card)] text-[var(--text)] shadow-[var(--shadow)] min-w-0">
        <div className="flex items-center gap-2.5 text-[var(--talk-text)] font-bold text-[20px] pb-2 border-b border-black/10">
          <Sparkles className="w-6 h-6 text-[var(--talk-strong)] stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <span>ElderVoice AI Assistant:</span>
        </div>
        <p className="text-[20px] sm:text-[22px] font-medium text-[var(--text)] mt-3 leading-relaxed break-words">
          {isProcessing ? (
            <span className="italic text-[var(--talk-text)]">
              Thinking carefully and preparing your answer...
            </span>
          ) : (
            aiResponse || getTranslation('greeting', selectedLanguage)
          )}
        </p>
      </div>

      {/* Manual Input Trigger & Quick Prompts Fallback Area */}
      <div className="p-[var(--space-3)] sm:p-[var(--space-4)] rounded-[var(--radius)] bg-[var(--card)] shadow-[var(--shadow)] min-w-0">
        <div className="flex items-center gap-2 mb-3 text-[var(--talk-text)] font-bold text-[18px]">
          <MessageSquare className="w-5 h-5 text-[var(--talk-strong)] flex-shrink-0" aria-hidden="true" />
          <span>Manual Input & Quick Fallback Options:</span>
        </div>

        <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-[var(--space-2)] min-w-0">
          <input
            type="text"
            value={manualInputText}
            onChange={(e) => setManualInputText(e.target.value)}
            onFocus={(e) => {
              onInputFocusChange?.(true);
              setTimeout(() => {
                e.target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 150);
            }}
            onBlur={() => onInputFocusChange?.(false)}
            placeholder="Type your question or request here..."
            disabled={isProcessing}
            className="w-full min-w-0 flex-1 min-h-[56px] px-4 py-3 bg-[var(--bg)] text-[var(--text)] font-semibold text-[18px] border-2 border-[var(--talk-bg)] rounded-2xl disabled:opacity-50 scroll-mb-24"
          />
          <button
            type="submit"
            disabled={!manualInputText.trim() || isProcessing}
            className="w-full sm:w-auto min-h-[56px] px-6 py-3 bg-[var(--talk-strong)] disabled:opacity-50 text-white font-bold text-[18px] rounded-2xl flex items-center justify-center gap-2 transition-transform duration-100 active:scale-[0.97] flex-shrink-0"
          >
            <Send className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
            <span>Send</span>
          </button>
        </form>

        <div className="mt-3 flex flex-col sm:flex-row sm:flex-wrap gap-[var(--space-2)]">
          <span className="text-[18px] font-bold text-[var(--text-muted)] sm:self-center">Quick Suggestions:</span>
          <button
            type="button"
            onClick={() => handleQuickPrompt('How can I contact my family?')}
            disabled={isProcessing}
            className="min-h-[56px] px-4 py-3 bg-[var(--talk-bg)] rounded-2xl text-[18px] font-bold text-[var(--talk-text)] transition-transform duration-100 active:scale-[0.97] text-left sm:text-center"
          >
            "How can I contact my family?"
          </button>
          <button
            type="button"
            onClick={() => handleQuickPrompt('What medications should I take today?')}
            disabled={isProcessing}
            className="min-h-[56px] px-4 py-3 bg-[var(--talk-bg)] rounded-2xl text-[18px] font-bold text-[var(--talk-text)] transition-transform duration-100 active:scale-[0.97] text-left sm:text-center"
          >
            "What medications today?"
          </button>
          <button
            type="button"
            onClick={() => handleQuickPrompt('I need assistance right now.')}
            disabled={isProcessing}
            className="min-h-[56px] px-4 py-3 bg-[var(--talk-bg)] rounded-2xl text-[18px] font-bold text-[var(--talk-text)] transition-transform duration-100 active:scale-[0.97] text-left sm:text-center"
          >
            "I need assistance"
          </button>
        </div>
      </div>
    </div>
  );
});

export default SeniorVoiceAssistant;
