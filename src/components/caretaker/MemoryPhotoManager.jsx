import React, { useState, useEffect, useRef } from 'react';
import { Camera, Plus, Trash2, AlertCircle, CheckCircle2, X, Image as ImageIcon } from 'lucide-react';
import { compressImage } from '../../utils/imageCompression.js';
import { MAX_CAPTION_LENGTH, MAX_TOTAL_PHOTOS } from '../../utils/memoryPhotoValidation.js';
import {
  subscribeToMemoryPhotos,
  uploadMemoryPhoto,
  deleteMemoryPhoto,
} from '../../services/memoryPhotoService.js';

export const MemoryPhotoManager = ({ familyMembers = [], personalFacts = [] }) => {
  const [photos, setPhotos] = useState([]);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const [selectedFile, setSelectedFile] = useState(null);
  const [compressedPreview, setCompressedPreview] = useState(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [caption, setCaption] = useState('');
  const [takenYear, setTakenYear] = useState('');
  const [personId, setPersonId] = useState('');
  const [memoryId, setMemoryId] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fileInputRef = useRef(null);

  useEffect(() => {
    const unsub = subscribeToMemoryPhotos(
      (list) => setPhotos(list),
      (err) => console.warn('[MemoryPhotoManager] subscription note:', err)
    );
    return () => unsub();
  }, []);

  const resetForm = () => {
    setSelectedFile(null);
    setCompressedPreview(null);
    setCaption('');
    setTakenYear('');
    setPersonId('');
    setMemoryId('');
    setErrorMsg('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleOpenAdd = () => {
    setErrorMsg('');
    setSuccessMsg('');
    setIsFormOpen(true);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    setErrorMsg('');
    setSuccessMsg('');
    setCompressedPreview(null);
    setSelectedFile(null);

    if (!file) return;

    setIsCompressing(true);
    try {
      const compressed = await compressImage(file);
      setSelectedFile(file);
      setCompressedPreview(compressed);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not process this photo.');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setIsCompressing(false);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!selectedFile || !compressedPreview) {
      setErrorMsg('Please choose a photo first.');
      return;
    }

    setIsUploading(true);
    try {
      const saved = await uploadMemoryPhoto(
        {
          file: selectedFile,
          caption,
          person_id: personId || null,
          memory_id: memoryId || null,
          taken_year: takenYear.trim() || null,
          created_by: 'caregiver',
        },
        {
          // Reuse already-compressed preview to avoid double-encoding
          compressImage: async () => compressedPreview,
        }
      );

      setPhotos((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setSuccessMsg('Photo saved!');
      resetForm();
      setIsFormOpen(false);
      setTimeout(() => setSuccessMsg(''), 3500);
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to upload photo.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteId) return;
    setIsDeleting(true);
    setErrorMsg('');
    try {
      await deleteMemoryPhoto(confirmDeleteId);
      setPhotos((prev) => prev.filter((p) => p.id !== confirmDeleteId));
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not delete photo.');
    } finally {
      setIsDeleting(false);
    }
  };

  const personNameById = new Map(familyMembers.map((p) => [p.id, p.name]));
  const memoryTitleById = new Map(
    personalFacts.map((f) => [f.id, `${f.category}: ${String(f.text || '').slice(0, 32)}`])
  );

  return (
    <div className="bg-white border-3 border-elderBlue-100 rounded-3xl p-4 sm:p-6 shadow-sm min-w-0 max-w-full overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-elderBlue-100">
        <div className="flex items-center gap-3 min-w-0">
          <Camera className="w-7 h-7 text-elderBlue-800 stroke-[2.5] flex-shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h4 className="text-xl sm:text-2xl font-bold text-elderBlue-950 break-words">
              Memory Photos ({photos.length}/{MAX_TOTAL_PHOTOS})
            </h4>
            <p className="text-base sm:text-lg text-elderBlue-700 break-words">
              Upload photos linked to loved ones or memories (max 5 per person/memory).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-2xl bg-elderBlue-900 text-warmWhite font-bold text-base sm:text-lg hover:bg-elderBlue-950 flex items-center justify-center gap-2 flex-shrink-0"
        >
          <Plus className="w-5 h-5" aria-hidden="true" />
          <span>Add photo</span>
        </button>
      </div>

      {successMsg && (
        <div className="mt-4 p-3.5 rounded-2xl bg-emeraldSuccess-50 border-2 border-emeraldSuccess-300 text-emeraldSuccess-900 text-base font-bold flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emeraldSuccess-700 flex-shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="mt-4 p-3.5 rounded-2xl bg-crimsonAlert-50 border-2 border-crimsonAlert-300 text-crimsonAlert-900 text-base font-bold flex items-center gap-2">
          <AlertCircle className="w-5 h-5 text-crimsonAlert-700 flex-shrink-0" aria-hidden="true" />
          <span className="break-words">{errorMsg}</span>
        </div>
      )}

      {/* Upload Form */}
      {isFormOpen && (
        <form
          onSubmit={handleUpload}
          className="mt-4 p-4 rounded-2xl bg-elderBlue-50 border-2 border-elderBlue-200 space-y-4 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-lg font-bold text-elderBlue-950">Upload a Memory Photo</span>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setIsFormOpen(false);
              }}
              aria-label="Close photo upload form"
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-elderBlue-800 hover:bg-elderBlue-100"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* File Picker (accept image/* allows camera or photo library on mobile) */}
          <div className="space-y-2">
            <label
              htmlFor="memory-photo-file"
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-white border-2 border-dashed border-elderBlue-400 text-elderBlue-900 font-bold text-base flex items-center justify-center gap-2 cursor-pointer hover:bg-elderBlue-100"
            >
              <ImageIcon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
              <span>{selectedFile ? 'Choose a different photo' : 'Choose photo or take picture'}</span>
            </label>
            <input
              ref={fileInputRef}
              id="memory-photo-file"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="sr-only"
            />
          </div>

          {isCompressing && (
            <div className="p-3 rounded-xl bg-white border-2 border-elderBlue-200 text-elderBlue-900 text-base font-semibold flex items-center gap-2.5">
              <div className="w-5 h-5 border-2 border-elderBlue-800 border-t-transparent rounded-full animate-spin flex-shrink-0" />
              <span>Compressing &amp; removing location metadata...</span>
            </div>
          )}

          {compressedPreview && (
            <div className="bg-white border-2 border-elderBlue-200 rounded-2xl p-3 space-y-2">
              <img
                src={compressedPreview.dataUrl}
                alt="Selected photo preview"
                className="w-full max-h-56 object-contain rounded-xl bg-warmWhite-paper"
              />
              <p className="text-sm font-semibold text-elderBlue-700">
                Ready: {compressedPreview.width}×{compressedPreview.height}px · {Math.round(compressedPreview.bytes / 1024)} KB (JPEG)
              </p>
            </div>
          )}

          {/* Caption w/ counter */}
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="memory-photo-caption" className="text-base font-bold text-elderBlue-950">
                Caption
              </label>
              <span className="text-sm font-semibold text-elderBlue-700">
                {caption.length}/{MAX_CAPTION_LENGTH}
              </span>
            </div>
            <input
              id="memory-photo-caption"
              type="text"
              maxLength={MAX_CAPTION_LENGTH}
              value={caption}
              onChange={(e) => setCaption(e.target.value.slice(0, MAX_CAPTION_LENGTH))}
              placeholder="e.g. Sarah and Leo at the rose garden"
              className="w-full min-w-0 min-h-[48px] px-3 text-base font-semibold bg-white border-2 border-elderBlue-200 rounded-xl text-elderBlue-950"
            />
          </div>

          {/* Optional Year + Link Dropdowns */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
            <div className="min-w-0">
              <label htmlFor="memory-photo-year" className="block text-base font-bold text-elderBlue-950 mb-1">
                Year (optional)
              </label>
              <input
                id="memory-photo-year"
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={takenYear}
                onChange={(e) => setTakenYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="e.g. 1998"
                className="w-full min-w-0 min-h-[48px] px-3 text-base font-semibold bg-white border-2 border-elderBlue-200 rounded-xl text-elderBlue-950"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="memory-photo-person" className="block text-base font-bold text-elderBlue-950 mb-1">
                Link to Person
              </label>
              <select
                id="memory-photo-person"
                value={personId}
                onChange={(e) => setPersonId(e.target.value)}
                className="w-full min-w-0 min-h-[48px] px-3 text-base font-semibold bg-white border-2 border-elderBlue-200 rounded-xl text-elderBlue-950"
              >
                <option value="">None</option>
                {familyMembers.map((fm) => (
                  <option key={fm.id} value={fm.id}>
                    {fm.name} ({fm.relationship})
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="memory-photo-memory" className="block text-base font-bold text-elderBlue-950 mb-1">
                Link to Memory
              </label>
              <select
                id="memory-photo-memory"
                value={memoryId}
                onChange={(e) => setMemoryId(e.target.value)}
                className="w-full min-w-0 min-h-[48px] px-3 text-base font-semibold bg-white border-2 border-elderBlue-200 rounded-xl text-elderBlue-950"
              >
                <option value="">None</option>
                {personalFacts.map((fact) => (
                  <option key={fact.id} value={fact.id}>
                    [{fact.category}] {String(fact.text || '').slice(0, 36)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="submit"
              disabled={!compressedPreview || isCompressing || isUploading}
              className="w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-xl bg-emeraldSuccess-700 hover:bg-emeraldSuccess-800 disabled:opacity-50 text-white font-bold text-base"
            >
              {isUploading ? 'Saving Photo...' : 'Save Photo'}
            </button>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setIsFormOpen(false);
              }}
              className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-xl bg-white border-2 border-elderBlue-200 text-elderBlue-900 font-bold text-base hover:bg-elderBlue-100"
            >
              Cancel
            </button>
          </div>

          <p className="text-sm font-medium text-elderBlue-700">
            Photos are stored privately and only shown to the senior and caregivers.
          </p>
        </form>
      )}

      {/* Existing Photos List */}
      {photos.length > 0 && (
        <div className="mt-4 space-y-3">
          {photos.map((photo) => {
            const linkedPerson = photo.person_id ? personNameById.get(photo.person_id) : null;
            const linkedMemory = photo.memory_id ? memoryTitleById.get(photo.memory_id) : null;

            return (
              <div
                key={photo.id}
                className="p-3 rounded-2xl bg-warmWhite-paper border-2 border-elderBlue-200 flex items-center justify-between gap-3 min-w-0"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <img
                    src={photo.data_url}
                    alt={photo.caption || 'Memory photo'}
                    className="w-16 h-16 rounded-xl object-cover border border-elderBlue-200 flex-shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold text-elderBlue-950 break-words">
                      {photo.caption || '(No caption)'}
                    </p>
                    <p className="text-sm font-semibold text-elderBlue-700 break-words">
                      {[
                        photo.taken_year ? `${photo.taken_year}` : null,
                        linkedPerson ? `Person: ${linkedPerson}` : null,
                        linkedMemory ? `Memory: ${linkedMemory}` : null,
                        `${Math.round((photo.bytes || 0) / 1024)} KB`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(photo.id)}
                  aria-label={`Delete photo ${photo.caption || photo.id}`}
                  className="min-h-[48px] min-w-[48px] p-2.5 text-crimsonAlert-700 hover:bg-crimsonAlert-50 rounded-xl flex items-center justify-center flex-shrink-0"
                >
                  <Trash2 className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDeleteId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete photo"
          className="fixed inset-0 z-50 bg-elderBlue-950/60 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl border-3 border-elderBlue-200 p-6 max-w-md w-full space-y-4 shadow-xl">
            <h5 className="text-xl font-extrabold text-elderBlue-950">Delete this photo?</h5>
            <p className="text-base text-elderBlue-800 font-medium">
              This will permanently remove the photo from the memory album.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-crimsonAlert-700 hover:bg-crimsonAlert-800 text-white font-bold text-base"
              >
                {isDeleting ? 'Deleting...' : 'Delete Photo'}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setConfirmDeleteId(null)}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-elderBlue-100 hover:bg-elderBlue-200 text-elderBlue-950 font-bold text-base"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MemoryPhotoManager;
