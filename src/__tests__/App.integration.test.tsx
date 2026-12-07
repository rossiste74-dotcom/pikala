import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';

describe('App Integration — Flusso completo Raccoglitore 3x3, Scambia e Fratelli', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('onboarding -> griglia 3x3 -> +1/+2 Doppia -> barra avanzamento -> navigazione tab', () => {
    render(<App />);

    // [REQ-01] Onboarding senza login
    expect(screen.getByText('Benvenuto in PikaLa!')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Come ti chiami?'), {
      target: { value: 'Leo' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Apri il mio Raccoglitore/i }));

    expect(screen.getByText('Ciao, Leo!')).toBeInTheDocument();
    expect(screen.getByText('Pagina 1 di 2')).toBeInTheDocument();

    // [REQ-02, REQ-03, REQ-05] Aggiunta carta + verifica badge Doppia e barra avanzamento
    const addBulbasaurBtn = screen.getByRole('button', {
      name: /Aggiungi una copia di Bulbasaur/i,
    });
    fireEvent.click(addBulbasaurBtn);
    expect(screen.getByText('1/165 — 1%')).toBeInTheDocument();

    fireEvent.click(addBulbasaurBtn);
    expect(screen.getByText('Doppia ×1')).toBeInTheDocument();

    // Navigazione su Tab Scambia [REQ-08, REQ-09, REQ-10]
    fireEvent.click(screen.getByRole('button', { name: /Scambia/i }));
    expect(screen.getByText('Salva-Scambi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Le mie Doppie \(1\)/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Check Carta Vera/i }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('1. Colore del Dorso')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Ho capito, chiudi guida/i }));

    // Navigazione su Tab Fratelli [REQ-11]
    fireEvent.click(screen.getByRole('button', { name: /Fratelli/i }));
    expect(screen.getByText('Fratelli Dex')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Esporta per Fratello \/ Backup/i })
    ).toBeInTheDocument();
  });
});
