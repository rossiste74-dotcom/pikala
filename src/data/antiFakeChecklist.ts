export interface AntiFakeCheckItem {
  id: string;
  title: string;
  authenticCue: string;
  fakeWarning: string;
  quickTip: string;
}

export const ANTI_FAKE_CHECKLIST: AntiFakeCheckItem[] = [
  {
    id: 'back-color',
    title: '1. Colore del Dorso',
    authenticCue:
      'Blu profondo e ricco di dettagli nella cornice e nei vortici dietro la Poké Ball.',
    fakeWarning:
      'Blu slavato, troppo chiaro o tendente al viola/celeste uniforme con bordi sfocati.',
    quickTip: 'Confrontala affiancandola a una carta comune sicuramente uscita da una bustina.',
  },
  {
    id: 'font-hp',
    title: '2. Font, PS/HP e Accenti',
    authenticCue:
      'Caratteri nitidi e uniformi; "Pokémon" ha sempre l\'accento acuto sulla "é".',
    fakeWarning:
      'Testi sottili o troppo larghi, numeri PS/HP sproporzionati o errori di stampa ("Pokemon").',
    quickTip: 'Controlla la riga del copyright in basso e la spaziatura tra il numero e gli attacchi.',
  },
  {
    id: 'holo-texture',
    title: '3. Effetto Olografico & Texture',
    authenticCue:
      'Le carte ex, Ultra Rare e SIR hanno riflesso diagonale e spesso una texture zigrinata (impronta).',
    fakeWarning:
      'Superficie liscia a specchio con arcobaleno verticale continuo su tutta la carta.',
    quickTip: 'Inclina la carta sotto la luce: le vere Rare Illustrazione Speciali brillano a rilievo.',
  },
  {
    id: 'card-edge',
    title: '4. Bordo e Qualità del Cartoncino',
    authenticCue:
      'Cartoncino consistente con sottile linea scura centrale osservando il taglio laterale.',
    fakeWarning:
      'Carta troppo sottile, lucida come plastica o bordi tagliati storti rispetto alla figura.',
    quickTip: 'Non piegarla! Basta guardare il bordino di taglio alla luce.',
  },
  {
    id: 'rock-paper-scissors',
    title: '5. Assenza Simboli Morra Cinese',
    authenticCue:
      'Solo simboli Energia ufficiali, debolezza, resistenza e costo di ritirata.',
    fakeWarning:
      'Icone di Sasso, Carta o Forbici vicino agli attacchi o valori di danno assurdi (es. 10000).',
    quickTip: 'Se vedi Sasso/Carta/Forbici o HP superiori a 350, è sicuramente non originale.',
  },
];
