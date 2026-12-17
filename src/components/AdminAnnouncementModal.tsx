import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { ImagePlus, Megaphone, Trash2, X } from 'lucide-react';
import {
  ANNOUNCEMENT_BADGES,
  type AnnouncementFormPayload,
  type AppAnnouncement,
  type MobileApp,
} from '../types/app';
import { validateAnnouncementInput } from '../utils/catalogLogic';

interface AdminAnnouncementModalProps {
  user: User;
  apps: MobileApp[];
  existing?: AppAnnouncement | null;
  onClose: () => void;
  onSave: (payload: AnnouncementFormPayload, existing?: AppAnnouncement | null) => Promise<void>;
}

export function AdminAnnouncementModal({
  user,
  apps,
  existing,
  onClose,
  onSave,
}: AdminAnnouncementModalProps) {
  const [title, setTitle] = useState(existing?.title ?? '');
  const [badge, setBadge] = useState(existing?.badge ?? 'Annonce');
  const [message, setMessage] = useState(existing?.message ?? '');
  const [imageUrl, setImageUrl] = useState(existing?.imageUrl ?? '');
  const [linkedAppId, setLinkedAppId] = useState(existing?.linkedAppId ?? '');
  const [ctaLabel, setCtaLabel] = useState(existing?.ctaLabel ?? 'Découvrir');
  const [active, setActive] = useState(existing?.active ?? true);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const handleImageSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setUploadingImage(true);
    setErrors([]);
    try {
      const token = await user.getIdToken();
      const formData = new FormData();
      formData.append('image', file);
      const resp = await fetch('/api/admin/upload-media', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Impossible de téléverser la bannière.');
      }
      setImageUrl(data.url);
    } catch (err) {
      setErrors([
        err instanceof Error ? err.message : 'Erreur réseau lors de l’envoi de l’image.',
      ]);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const selectedApp = apps.find((a) => a.id === linkedAppId);

    const payload: AnnouncementFormPayload = {
      title: title.trim(),
      badge: badge.trim() || 'Annonce',
      message: message.trim(),
      imageUrl: imageUrl.trim(),
      linkedAppId: selectedApp ? selectedApp.id : '',
      linkedAppName: selectedApp ? selectedApp.name.slice(0, 80) : '',
      ctaLabel: selectedApp ? (ctaLabel.trim() || 'Découvrir').slice(0, 40) : '',
      active,
    };

    const validationErrors = validateAnnouncementInput(payload);
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSaving(true);
    setErrors([]);
    try {
      await onSave(payload, existing);
      onClose();
    } catch (err) {
      setErrors([
        err instanceof Error
          ? err.message
          : 'Erreur lors de la publication de l’annonce.',
      ]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/65 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-announcement-title"
    >
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <Megaphone className="w-5 h-5 text-[#01875F] dark:text-emerald-400" />
            <div>
              <h2
                id="admin-announcement-title"
                className="text-base sm:text-lg font-bold text-zinc-900 dark:text-zinc-50"
              >
                {existing ? 'Modifier l’annonce' : 'Publier une annonce'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Mettez en avant une sortie, une promotion ou une mise à jour sur la boutique.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre d'annonce"
            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
          {errors.length > 0 && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 space-y-1">
              {errors.map((err, idx) => (
                <p key={idx} className="text-xs text-red-700 dark:text-red-300">
                  {err}
                </p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="ann-title"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Titre de l’annonce *
              </label>
              <input
                id="ann-title"
                type="text"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. Nouvelle application disponible !"
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="ann-badge"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Badge *
              </label>
              <select
                id="ann-badge"
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
              >
                {ANNOUNCEMENT_BADGES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="ann-message"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
            >
              Message de l’annonce *
            </label>
            <textarea
              id="ann-message"
              rows={3}
              required
              maxLength={600}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Décrivez votre annonce pour les visiteurs du store..."
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
            />
          </div>

          {/* Linked Application & CTA */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="ann-linked-app"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Application associée (optionnel)
              </label>
              <select
                id="ann-linked-app"
                value={linkedAppId}
                onChange={(e) => setLinkedAppId(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
              >
                <option value="">Aucune application liée</option>
                {apps.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.name} (v{app.version})
                  </option>
                ))}
              </select>
            </div>

            {linkedAppId && (
              <div>
                <label
                  htmlFor="ann-cta"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
                >
                  Texte du bouton
                </label>
                <input
                  id="ann-cta"
                  type="text"
                  maxLength={40}
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  placeholder="Découvrir"
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100"
                />
              </div>
            )}
          </div>

          {/* Optional Banner Image */}
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Image / bannière (optionnelle)
              </p>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-200 cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5 text-[#01875F] dark:text-emerald-400" />
                  <span>{uploadingImage ? 'Envoi...' : 'Importer une image'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageSelect}
                    className="sr-only"
                  />
                </label>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    aria-label="Retirer l'image de l'annonce"
                    className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {imageUrl ? (
              <div className="aspect-[16/7] w-full rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900">
                <img
                  src={imageUrl}
                  alt="Aperçu de la bannière"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Ajoutez une image promotionnelle au format paysage pour illustrer votre annonce.
              </p>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 rounded border-zinc-300 text-[#01875F]"
            />
            <span>Afficher immédiatement sur la boutique</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="px-5 py-2 rounded-lg bg-[#01875F] hover:bg-[#016d4c] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {saving
                ? 'Publication...'
                : existing
                ? 'Enregistrer l’annonce'
                : 'Publier l’annonce'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
