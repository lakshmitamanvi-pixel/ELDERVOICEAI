import React, { useState, useEffect } from 'react';
import { ImageOff } from 'lucide-react';

/**
 * Senior-friendly lazy-loaded photo frame with loading skeleton and graceful
 * fallback (never shows a broken image icon).
 */
export const MemoryPhotoFrame = ({
  src,
  alt,
  className = '',
  containerClassName = '',
  fallbackLabel = 'Photo unavailable',
  compact = false,
}) => {
  const [status, setStatus] = useState(src ? 'loading' : 'error');

  useEffect(() => {
    setStatus(src ? 'loading' : 'error');
  }, [src]);

  if (!src || status === 'error') {
    return (
      <div
        role="img"
        aria-label={alt || fallbackLabel}
        className={`flex flex-col items-center justify-center gap-1.5 bg-[var(--bg)] text-[var(--muted)] rounded-[var(--radius)] ${
          compact ? 'w-20 h-20 p-2' : 'w-full min-h-[160px] p-4'
        } ${containerClassName}`}
      >
        <ImageOff className={compact ? 'w-6 h-6' : 'w-8 h-8'} aria-hidden="true" />
        {!compact && <span className="text-[16px] font-semibold">{fallbackLabel}</span>}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-[var(--radius)] bg-[var(--bg)] ${containerClassName}`}>
      {status === 'loading' && (
        <div
          aria-hidden="true"
          className={`animate-pulse bg-[var(--bg)] ${
            compact ? 'w-20 h-20' : 'w-full h-48'
          }`}
        />
      )}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onLoad={() => setStatus('loaded')}
        onError={() => setStatus('error')}
        className={`${className} ${status === 'loading' ? 'opacity-0 absolute inset-0' : 'opacity-100'}`}
      />
    </div>
  );
};

export default MemoryPhotoFrame;
