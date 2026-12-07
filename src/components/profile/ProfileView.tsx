import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, Eye, EyeOff, KeyRound, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { AVATAR_OPTIONS } from '../../data/avatars';
import { shareOrDownloadJson } from '../../services/siblingSync';
import { buildFullVaultBackupJson } from '../../services/storage';
import type { PikalaVault, ScanMode, ScannerSettings } from '../../types/vault';
import { AvatarBadge } from '../ui/AvatarBadge';
import { ModalDialog } from '../ui/ModalDialog';

interface ProfileViewProps {
  vault: PikalaVault;
  onSaveProfile: (name: string, avatarId: string) => void;
  onUpdateScannerSettings: (patch: Partial<ScannerSettings>) => void;
  onRemoveCachedSet: (setId: string) => Promise<void>;
  onClearExtraSets: () => Promise<void>;
  onRestoreBackup: (jsonText: string) => void;
  onResetVault: () => void;
}

export function ProfileView({
  vault,
  onSaveProfile,
  onUpdateScannerSettings,
  onRemoveCachedSet,
  onClearExtraSets,
  onRestoreBackup,
  onResetVault,
}: ProfileViewProps) {
  const [name, setName] = useState(vault.myCollection.profile.name);
  const [avatarId, setAvatarId] = useState(vault.myCollection.profile.avatarId);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [includeKeysInBackup, setIncludeKeysInBackup] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const ownedEntries = Object.values(vault.myCollection.cards).filter((c) => c.qty >= 1);
  const totalCopies = ownedEntries.reduce((acc, c) => acc + c.qty, 0);
  const dupesTotal = ownedEntries.reduce((acc, c) => acc + Math.max(0, c.qty - 1), 0);

  const handleProfileSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSaveProfile(name.trim(), avatarId);
    setFeedback('Profilo aggiornato!');
  };

  const handleFullBackupExport = async () => {
    const { filename, json } = buildFullVaultBackupJson(vault, includeKeysInBackup);
    await shareOrDownloadJson(filename, json);
    setFeedback(`Backup completo ${filename} esportato.`);
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      onRestoreBackup(text);
      setFeedback('Backup completo ripristinato con successo!');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'File di backup non valido.');
    }
  };

  return (
    <section className="space-y-4">
      {/* Riepilogo Profilo & Modifica */}
      <form
        onSubmit={handleProfileSubmit}
        className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-4"
      >
        <div className="flex items-center gap-3">
          <AvatarBadge avatarId={avatarId} size="lg" />
          <div className="min-w-0">
            <h1 className="text-lg font-black text-pikala-navy truncate">
              {vault.myCollection.profile.name}
            </h1>
            <p className="text-xs font-bold text-slate-500">
              {ownedEntries.length} carte uniche · {totalCopies} copie · {dupesTotal} doppie
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="profile-name" className="block text-xs font-extrabold text-slate-600 mb-1">
            Nome Allenatore
          </label>
          <input
            id="profile-name"
            type="text"
            maxLength={24}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full min-h-11 rounded-xl border border-slate-200 px-3 text-sm font-bold text-pikala-navy"
          />
        </div>

        <div>
          <span className="block text-xs font-extrabold text-slate-600 mb-1.5">Avatar</span>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {AVATAR_OPTIONS.map((av) => (
              <button
                key={av.id}
                type="button"
                onClick={() => setAvatarId(av.id)}
                title={av.name}
                className={`min-h-11 rounded-xl border-2 text-xl flex items-center justify-center ${
                  avatarId === av.id
                    ? 'border-pikala-blue bg-blue-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {av.emoji}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          className="min-h-11 px-4 rounded-2xl bg-pikala-yellow text-pikala-navy font-extrabold text-xs inline-flex items-center gap-1.5 shadow-2xs"
        >
          <Save className="w-4 h-4" />
          Salva Profilo
        </button>
      </form>

      {/* Impostazioni Scanner & BYOK AI */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3.5">
        <h2 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-pikala-blue" />
          Impostazioni Scanner &amp; Chiavi BYOK
        </h2>

        <div>
          <label
            htmlFor="default-scan-mode"
            className="block text-xs font-extrabold text-slate-600 mb-1"
          >
            Modalità fotocamera predefinita
          </label>
          <select
            id="default-scan-mode"
            value={vault.scannerSettings.defaultScanMode}
            onChange={(e) =>
              onUpdateScannerSettings({ defaultScanMode: e.target.value as ScanMode })
            }
            className="w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-pikala-navy"
          >
            <option value="single">Carta Singola (Offline)</option>
            <option value="binder_3x3">Pagina Raccoglitore 3×3 (Offline)</option>
            <option value="ai_multi">Scatto Libero Multi-Carta (BYOK AI)</option>
          </select>
        </div>

        <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
          <span className="text-xs font-bold text-pikala-navy">
            Salta automaticamente tasche vuote nella pagina 3×3
          </span>
          <input
            type="checkbox"
            checked={vault.scannerSettings.autoSkipEmptySlots}
            onChange={(e) =>
              onUpdateScannerSettings({ autoSkipEmptySlots: e.target.checked })
            }
            className="w-5 h-5 accent-pikala-blue"
          />
        </label>

        <div>
          <label htmlFor="gemini-byok" className="block text-xs font-extrabold text-slate-600 mb-1">
            Gemini API Key (BYOK — salvata solo su questo dispositivo)
          </label>
          <div className="flex gap-2">
            <input
              id="gemini-byok"
              type={showGeminiKey ? 'text' : 'password'}
              value={vault.scannerSettings.geminiApiKey ?? ''}
              onChange={(e) => onUpdateScannerSettings({ geminiApiKey: e.target.value })}
              placeholder="AIza..."
              autoComplete="off"
              className="flex-1 min-h-11 rounded-xl border border-slate-200 px-3 text-xs font-mono text-pikala-navy"
            />
            <button
              type="button"
              onClick={() => setShowGeminiKey((v) => !v)}
              aria-label="Mostra o nascondi chiave Gemini"
              className="min-h-11 min-w-11 rounded-xl bg-slate-100 text-slate-600 inline-flex items-center justify-center"
            >
              {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Non viene mai inclusa nei file condivisi con tuo fratello.
          </p>
        </div>

        <div>
          <label htmlFor="ptcg-key" className="block text-xs font-extrabold text-slate-600 mb-1">
            Pokémon TCG API Key (opzionale)
          </label>
          <input
            id="ptcg-key"
            type="password"
            value={vault.scannerSettings.pokemonTcgApiKey ?? ''}
            onChange={(e) => onUpdateScannerSettings({ pokemonTcgApiKey: e.target.value })}
            placeholder="Opzionale (aumenta il limite richieste)"
            autoComplete="off"
            className="w-full min-h-11 rounded-xl border border-slate-200 px-3 text-xs font-mono text-pikala-navy"
          />
        </div>
      </div>

      {/* Gestione Cache Set Offline */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black text-pikala-navy">Cache Espansioni Offline</h2>
          <button
            type="button"
            onClick={() => void onClearExtraSets()}
            className="text-xs font-bold text-rose-600 hover:underline py-1"
          >
            Ripristina solo set base
          </button>
        </div>
        <ul className="divide-y divide-slate-100">
          {Object.values(vault.cachedSets).map((setObj) => (
            <li key={setObj.setId} className="py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-pikala-navy truncate">{setObj.name}</p>
                <p className="text-[11px] text-slate-500">
                  {setObj.cards.length} carte in cache ·{' '}
                  {setObj.isSeedSubset ? 'Anteprima seed' : 'Completo offline'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onRemoveCachedSet(setObj.setId)}
                aria-label={`Pulisci cache ${setObj.name}`}
                className="min-h-11 min-w-11 rounded-xl bg-slate-100 text-slate-600 inline-flex items-center justify-center"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Backup Completo & Reset */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <h2 className="text-sm font-black text-pikala-navy">Backup Completo &amp; Ripristino</h2>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
          <input
            type="checkbox"
            checked={includeKeysInBackup}
            onChange={(e) => setIncludeKeysInBackup(e.target.checked)}
            className="w-4 h-4 accent-pikala-blue"
          />
          Includi chiavi API personali nel backup completo
        </label>

        <div className="grid sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleFullBackupExport()}
            className="min-h-11 px-4 rounded-2xl bg-slate-100 text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            Scarica Backup Vault
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="min-h-11 px-4 rounded-2xl bg-slate-100 text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-1.5"
          >
            <Upload className="w-4 h-4" />
            Ripristina Backup
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleRestoreFile(e)}
            className="hidden"
          />
        </div>

        <button
          type="button"
          onClick={() => setConfirmResetOpen(true)}
          className="w-full min-h-11 rounded-2xl bg-rose-50 text-rose-700 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 border border-rose-200"
        >
          <RotateCcw className="w-4 h-4" />
          Cancella tutti i dati locali
        </button>

        {feedback && (
          <p className="text-xs font-bold text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">
            {feedback}
          </p>
        )}
      </div>

      <ModalDialog
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="Azzerare il dispositivo?"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Questa azione elimina il tuo profilo, il raccoglitore e i set scaricati da questo
            dispositivo. Hai già scaricato un backup?
          </p>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmResetOpen(false)}
              className="min-h-11 px-4 rounded-xl bg-slate-100 text-pikala-navy font-bold text-xs"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmResetOpen(false);
                onResetVault();
              }}
              className="min-h-11 px-4 rounded-xl bg-pikala-red text-white font-extrabold text-xs"
            >
              Sì, azzera tutto
            </button>
          </div>
        </div>
      </ModalDialog>
    </section>
  );
}
