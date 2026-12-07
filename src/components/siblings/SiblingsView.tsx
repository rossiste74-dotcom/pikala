import { useRef, useState, type ChangeEvent } from 'react';
import { Share2, Trash2, Upload } from 'lucide-react';
import { shareOrDownloadJson } from '../../services/siblingSync';
import { buildBrotherExportPayload } from '../../services/storage';
import type { PikalaVault, TradePreloadPayload } from '../../types/vault';
import { AvatarBadge } from '../ui/AvatarBadge';
import { MatchmakerPanel } from './MatchmakerPanel';
import { TeamVaultPanel } from './TeamVaultPanel';

type SiblingSubTab = 'matchmaker' | 'team_vault';

interface SiblingsViewProps {
  vault: PikalaVault;
  onUpdateVault: (next: PikalaVault) => void;
  onImportBrotherJson: (jsonText: string) => string | undefined;
  onClearBrother: () => void;
  onSimulateTrade: (payload: TradePreloadPayload) => void;
}

export function SiblingsView({
  vault,
  onUpdateVault,
  onImportBrotherJson,
  onClearBrother,
  onSimulateTrade,
}: SiblingsViewProps) {
  const [subTab, setSubTab] = useState<SiblingSubTab>('matchmaker');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportForBrother = async () => {
    setStatusMsg(null);
    try {
      const { filename, json, updatedVault } = buildBrotherExportPayload(vault);
      onUpdateVault(updatedVault);
      const method = await shareOrDownloadJson(filename, json);
      setStatusMsg({
        type: 'ok',
        text:
          method === 'shared'
            ? `File ${filename} pronto per la condivisione con tuo fratello!`
            : `File ${filename} scaricato! Invialo a tuo fratello via AirDrop, WhatsApp o email.`,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Errore durante esportazione JSON.',
      });
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setStatusMsg(null);
    try {
      const text = await file.text();
      const warning = onImportBrotherJson(text);
      setStatusMsg({
        type: 'ok',
        text: warning
          ? `${warning} Collezione caricata in sola lettura.`
          : 'Collezione del fratello importata in sola lettura!',
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Impossibile leggere il file selezionato.',
      });
    }
  };

  const brother = vault.brotherCollection;

  return (
    <section className="space-y-4">
      {/* Azioni Sync Export / Import [REQ-11, REQ-12] */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div>
          <h1 className="text-lg font-black text-pikala-navy">Fratelli Dex</h1>
          <p className="text-xs font-semibold text-slate-600">
            Scambiate i vostri file <code>.json</code> senza account né internet: la collezione di
            tuo fratello resta sempre in sola lettura.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleExportForBrother()}
            className="min-h-12 px-4 rounded-2xl bg-pikala-yellow text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-2 shadow-2xs"
          >
            <Share2 className="w-4 h-4" />
            Esporta per Fratello / Backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-12 px-4 rounded-2xl bg-pikala-blue text-white font-extrabold text-xs inline-flex items-center justify-center gap-2 shadow-2xs"
          >
            <Upload className="w-4 h-4" />
            Importa JSON Fratello
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </div>

        {statusMsg && (
          <p
            className={`text-xs font-bold rounded-2xl px-3 py-2 ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            {statusMsg.text}
          </p>
        )}
      </div>

      {/* Stato Collezione Fratello o Guida Vuota */}
      {!brother ? (
        <div className="bg-white rounded-3xl border-2 border-dashed border-slate-200 p-6 text-center space-y-2">
          <p className="text-sm font-extrabold text-pikala-navy">
            Nessun file fratello importato
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Premi <strong>"Importa JSON Fratello"</strong> per caricare il file esportato dal
            dispositivo di tuo fratello e sbloccare il Matchmaker Scambi e il Team Vault!
          </p>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-3xl border border-emerald-200 p-3.5 shadow-2xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <AvatarBadge avatarId={brother.snapshot.profile.avatarId} size="md" />
              <div className="min-w-0">
                <p className="text-sm font-black text-pikala-navy truncate">
                  {brother.snapshot.profile.name}{' '}
                  <span className="ml-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                    Sola Lettura
                  </span>
                </p>
                <p className="text-xs font-semibold text-slate-500">
                  Aggiornato il{' '}
                  {new Date(brother.importedAt).toLocaleString('it-IT', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClearBrother}
              aria-label="Rimuovi slot fratello"
              className="min-h-11 min-w-11 rounded-xl bg-rose-50 text-rose-600 inline-flex items-center justify-center hover:bg-rose-100"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          {/* Sotto-viste Fratelli Dex [REQ-13] */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSubTab('matchmaker')}
              className={`min-h-11 rounded-2xl text-xs font-extrabold transition ${
                subTab === 'matchmaker'
                  ? 'bg-pikala-navy text-pikala-yellow shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Matchmaker Scambi
            </button>
            <button
              type="button"
              onClick={() => setSubTab('team_vault')}
              className={`min-h-11 rounded-2xl text-xs font-extrabold transition ${
                subTab === 'team_vault'
                  ? 'bg-pikala-navy text-pikala-yellow shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600'
              }`}
            >
              Collezione Unita (Team Vault)
            </button>
          </div>

          {subTab === 'matchmaker' ? (
            <MatchmakerPanel
              myCollection={vault.myCollection}
              brotherCollection={brother.snapshot}
              onSimulateTrade={onSimulateTrade}
            />
          ) : (
            <TeamVaultPanel
              myCollection={vault.myCollection}
              brotherCollection={brother.snapshot}
              cachedSets={vault.cachedSets}
            />
          )}
        </>
      )}
    </section>
  );
}
