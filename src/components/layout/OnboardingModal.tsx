import { useState, type FormEvent } from 'react';
import { Sparkles } from 'lucide-react';
import { AVATAR_OPTIONS } from '../../data/avatars';
import { ModalDialog } from '../ui/ModalDialog';

interface OnboardingModalProps {
  open: boolean;
  onComplete: (name: string, avatarId: string) => void;
}

export function OnboardingModal({ open, onComplete }: OnboardingModalProps) {
  const [name, setName] = useState('');
  const [avatarId, setAvatarId] = useState('pikachu');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onComplete(name.trim(), avatarId);
  };

  return (
    <ModalDialog
      open={open}
      title="Benvenuto in PikaLa!"
      allowLightDismiss={false}
      hideCloseButton
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <p className="text-sm text-slate-600 leading-relaxed">
          Crea il tuo raccoglitore Pokémon personale! Nessuna password, nessuna email: tutto resta
          salvato in modo sicuro su questo dispositivo, anche offline.
        </p>

        <div>
          <label htmlFor="onboarding-name" className="block text-sm font-bold text-pikala-navy mb-1.5">
            Come ti chiami?
          </label>
          <input
            id="onboarding-name"
            type="text"
            required
            maxLength={24}
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Es. Leo, Sofia, Marco..."
            className="w-full min-h-11 rounded-xl border-2 border-slate-200 px-3.5 py-2 text-base font-semibold text-pikala-navy focus:border-pikala-blue focus:outline-none"
          />
        </div>

        <div>
          <span className="block text-sm font-bold text-pikala-navy mb-2">
            Scegli il tuo compagno Avatar
          </span>
          <div className="grid grid-cols-4 gap-2">
            {AVATAR_OPTIONS.map((av) => {
              const selected = av.id === avatarId;
              return (
                <button
                  key={av.id}
                  type="button"
                  onClick={() => setAvatarId(av.id)}
                  className={`min-h-16 rounded-2xl p-2 flex flex-col items-center justify-center border-2 transition ${
                    selected
                      ? 'border-pikala-blue bg-blue-50 ring-2 ring-pikala-yellow'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <span className="text-2xl leading-none">{av.emoji}</span>
                  <span className="text-[11px] font-bold mt-1 text-pikala-navy truncate w-full text-center">
                    {av.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={!name.trim()}
          className="w-full min-h-12 rounded-2xl bg-pikala-yellow text-pikala-navy font-extrabold text-base shadow-md hover:bg-pikala-yellow-dark disabled:opacity-50 inline-flex items-center justify-center gap-2 transition"
        >
          <Sparkles className="w-5 h-5" />
          Apri il mio Raccoglitore
        </button>
      </form>
    </ModalDialog>
  );
}
