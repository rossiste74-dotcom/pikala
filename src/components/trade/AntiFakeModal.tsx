import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { ANTI_FAKE_CHECKLIST } from '../../data/antiFakeChecklist';
import { ModalDialog } from '../ui/ModalDialog';

interface AntiFakeModalProps {
  open: boolean;
  onClose: () => void;
}

export function AntiFakeModal({ open, onClose }: AntiFakeModalProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Check Carta Vera (Anti-Fake)"
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        <div className="rounded-2xl bg-blue-50 border border-blue-200 p-3 text-xs font-semibold text-pikala-navy flex items-start gap-2.5">
          <ShieldAlert className="w-5 h-5 text-pikala-blue shrink-0 mt-0.5" />
          <p>
            Prima di concludere uno scambio, controlla questi 5 dettagli rapidi sulla carta del
            tuo amico. Se qualcosa non torna, meglio chiedere a un genitore o non scambiare!
          </p>
        </div>

        <ul className="space-y-3">
          {ANTI_FAKE_CHECKLIST.map((item) => (
            <li
              key={item.id}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2"
            >
              <h2 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-pikala-green shrink-0" />
                {item.title}
              </h2>
              <div className="grid sm:grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5">
                  <p className="font-extrabold text-emerald-800 mb-0.5">Carta Vera ✓</p>
                  <p className="text-emerald-950 font-medium">{item.authenticCue}</p>
                </div>
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5">
                  <p className="font-extrabold text-rose-800 mb-0.5">Segnale Falsa ✗</p>
                  <p className="text-rose-950 font-medium">{item.fakeWarning}</p>
                </div>
              </div>
              <p className="text-[11px] font-bold text-slate-600">
                💡 Consiglio: {item.quickTip}
              </p>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-12 rounded-2xl bg-pikala-navy text-pikala-yellow font-extrabold text-sm"
        >
          Ho capito, chiudi guida
        </button>
      </div>
    </ModalDialog>
  );
}
