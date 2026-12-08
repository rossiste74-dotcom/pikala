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

    // Tasto Profilo nell'header apre le impostazioni riorganizzate con ricerca espansioni
    fireEvent.click(screen.getByRole('button', { name: /Profilo e impostazioni/i }));
    expect(screen.getByText(/Cache Espansioni & Download Offline/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Filtra espansioni')).toBeInTheDocument();
  });

  it('aggiunta manuale da HybridSearchBar apre subito il set/pagina giusto nella griglia 3x3', async () => {
    render(<App />);

    fireEvent.change(screen.getByLabelText('Come ti chiami?'), {
      target: { value: 'Pante' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Apri il mio Raccoglitore/i }));

    // Cerchiamo una carta di un'altra espansione (sv8) rispetto a sv3pt5 aperto all'avvio
    const searchInput = screen.getByLabelText('Ricerca ibrida carte Pokémon');
    fireEvent.change(searchInput, { target: { value: 'Ceruledge' } });
    fireEvent.click(screen.getByRole('button', { name: /^Cerca$/i }));

    const addBtn = await screen.findByRole('button', { name: /Aggiungi Ceruledge ex/i });
    fireEvent.click(addBtn);

    // Verifica che l'app salti automaticamente su sv8 (1/191) e mostri il messaggio di conferma
    expect(screen.getByText('1/191 — 1%')).toBeInTheDocument();
    expect(
      screen.getByText(/Carta "Ceruledge ex" \(036\/191\) aggiunta a "Scarlatto e Violetto — Scintille Folgoranti"/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Dettagli Ceruledge ex \(036\/191\)/i })
    ).toBeInTheDocument();
  });

  it('avvia in automatico l’import delle nuove carte quando viene condiviso un file JSON con nome e numero', async () => {
    const queue = [
      JSON.stringify([
        { nome: 'Pikachu ex', numero: '057/191' },
        { nome: 'Ceruledge ex', numero: '036/191' },
      ]),
    ];

    window.PikalaShareBridge = {
      consumeSharedJsonPayloads: () => {
        if (queue.length === 0) return '[]';
        const out = JSON.stringify(queue);
        queue.length = 0;
        return out;
      },
    };

    try {
      render(<App />);

      fireEvent.change(screen.getByLabelText('Come ti chiami?'), {
        target: { value: 'Ste' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Apri il mio Raccoglitore/i }));

      // Appena il profilo è pronto, il file condiviso viene importato automaticamente
      expect(
        await screen.findByText(/Importate automaticamente 2 nuove carte/i)
      ).toBeInTheDocument();
      expect(screen.getByText('2/191 — 1%')).toBeInTheDocument();
    } finally {
      delete window.PikalaShareBridge;
    }
  });

  it('riconosce un JSON condiviso da fratello e lo importa automaticamente in Fratelli Dex', async () => {
    const brotherSnapshot = {
      schemaVersion: 1,
      profile: { id: 'bro-123', name: 'Marco', avatarId: 'charizard' },
      cards: {
        'sv3pt5-25': {
          cardId: 'sv3pt5-25',
          setId: 'sv3pt5',
          number: '025/165',
          name: 'Pikachu',
          rarity: 'Common',
          imageSmall: 'https://example.com/pikachu.png',
          qty: 2,
          isWishlist: false,
          updatedAt: new Date().toISOString(),
        },
      },
    };
    const queue = [JSON.stringify(brotherSnapshot)];

    window.PikalaShareBridge = {
      consumeSharedJsonPayloads: () => {
        if (queue.length === 0) return '[]';
        const out = JSON.stringify(queue);
        queue.length = 0;
        return out;
      },
    };

    try {
      render(<App />);

      fireEvent.change(screen.getByLabelText('Come ti chiami?'), {
        target: { value: 'Adelaide' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Apri il mio Raccoglitore/i }));

      expect(
        await screen.findByText(/Collezione di Marco riconosciuta e importata automaticamente in Fratelli Dex/i)
      ).toBeInTheDocument();
      expect(screen.getByText('Fratelli Dex')).toBeInTheDocument();
    } finally {
      delete window.PikalaShareBridge;
    }
  });
});
