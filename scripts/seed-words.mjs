/**
 * The twelve demo words. Split out of `seed-data.mjs` so the reference content
 * can be read and edited without wading through the catalogue scaffolding.
 */

const ex = (german, persian) => ({ german, persian })

const noun = (article, plural, genitive = null) => ({ article, plural, genitive })
const adjective = (comparative = null, superlative = null, opposite = null) => ({
  comparative,
  superlative,
  opposite,
})
const register = (value, usageNote = null) => ({ register: value, usageNote })
const verb = (mainVerb, praeteritum, partizipPerfekt, auxiliary, isSeparable = false) => ({
  mainVerb,
  praeteritum,
  partizipPerfekt,
  auxiliary,
  isReflexive: false,
  reflexiveCase: null,
  isSeparable,
})

const meaning = (persian, germanExplanation, examples, overrides = {}) => ({
  persian,
  germanExplanation,
  persianNote: null,
  preposition: null,
  prepositionCase: null,
  isMain: true,
  examples,
  ...overrides,
})
export const words = [
  {
    id: 'seed_word_1',
    lemma: 'der Bahnhof',
    type: 'noun',
    cefrLevel: 'A1',
    isImportant: true,
    knownStatus: 'known',
    details: noun('der', 'die Bahnhöfe', 'des Bahnhofs'),
    sectionIds: ['seed_sec_5', 'seed_sec_6'],
    meanings: [
      meaning(
        'ایستگاه قطار',
        'Der Ort, an dem Züge halten und die Fahrgäste ein- und aussteigen.',
        [
          ex('Ich warte am Bahnhof auf den Zug.', 'من در ایستگاه قطار منتظر قطار هستم.'),
          ex(
            'Der Bahnhof ist fünf Minuten zu Fuß entfernt.',
            'ایستگاه قطار پنج دقیقه پیاده فاصله دارد.',
          ),
        ],
      ),
    ],
  },
  {
    id: 'seed_word_2',
    lemma: 'die Tasche',
    type: 'noun',
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'known',
    details: noun('die', 'die Taschen', 'der Tasche'),
    sectionIds: ['seed_sec_5'],
    meanings: [
      meaning('کیف، کیسه', 'Ein Behälter aus Stoff oder Leder, in dem man Sachen trägt.', [
        ex('Meine Tasche ist sehr schwer.', 'کیف من خیلی سنگین است.'),
        ex('Leg die Tasche bitte auf den Tisch.', 'لطفاً کیف را روی میز بگذار.'),
      ]),
    ],
  },
  {
    id: 'seed_word_3',
    lemma: 'der Schlüssel',
    type: 'noun',
    cefrLevel: 'A2',
    isImportant: false,
    knownStatus: 'unknown',
    details: noun('der', 'die Schlüssel', 'des Schlüssels'),
    sectionIds: ['seed_sec_1'],
    meanings: [
      meaning('کلید', 'Ein kleines Metallstück, mit dem man ein Schloss öffnet oder schließt.', [
        ex('Ich habe meinen Schlüssel verloren.', 'من کلیدم را گم کرده‌ام.'),
        ex('Gib mir bitte den Schlüssel.', 'لطفاً کلید را به من بده.'),
      ]),
    ],
  },
  {
    id: 'seed_word_4',
    lemma: 'die Wohnung',
    type: 'noun',
    cefrLevel: 'A2',
    isImportant: false,
    knownStatus: 'unknown',
    details: noun('die', 'die Wohnungen', 'der Wohnung'),
    sectionIds: ['seed_sec_1'],
    meanings: [
      meaning('آپارتمان، محل سکونت', 'Ein oder mehrere Räume zum Wohnen in einem Gebäude.', [
        ex('Wir haben eine neue Wohnung gefunden.', 'ما آپارتمان جدیدی پیدا کرده‌ایم.'),
        ex('Die Wohnung ist hell und ruhig.', 'آپارتمان روشن و آرام است.'),
      ]),
    ],
  },
  {
    id: 'seed_word_5',
    lemma: 'das Frühstück',
    type: 'noun',
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'known',
    details: noun('das', 'die Frühstücke', 'des Frühstücks'),
    sectionIds: ['seed_sec_2'],
    meanings: [
      meaning('صبحانه', 'Die erste Mahlzeit am Tag, die man morgens isst.', [
        ex('Zum Frühstück esse ich Brot und Käse.', 'برای صبحانه نان و پنیر می‌خورم.'),
        ex('Hast du schon gefrühstückt?', 'آیا صبحانه خوردی؟'),
      ]),
    ],
  },
  {
    id: 'seed_word_6',
    lemma: 'lecker',
    type: 'adjective',
    cefrLevel: 'A1',
    isImportant: false,
    knownStatus: 'known',
    details: adjective('leckerer', 'am leckersten', 'unschmackhaft'),
    sectionIds: ['seed_sec_2'],
    meanings: [
      meaning('خوشمزه', 'Wenn etwas gut schmeckt.', [
        ex('Diese Suppe ist wirklich lecker.', 'این سوپ واقعاً خوشمزه است.'),
        ex('Der Kuchen schmeckt lecker.', 'کیک خوشمزه است.'),
      ]),
    ],
  },
  {
    id: 'seed_word_7',
    lemma: 'gehen',
    type: 'verb',
    cefrLevel: 'A1',
    isImportant: true,
    knownStatus: 'known',
    details: verb('gehen', 'ging', 'gegangen', 'sein'),
    sectionIds: ['seed_sec_4'],
    meanings: [
      meaning('راه رفتن، رفتن', 'Sich zu Fuß von einem Ort zum anderen bewegen.', [
        ex('Wir gehen jeden Abend im Park.', 'ما هر شب در پارک قدم می‌زنیم.'),
        ex('Ich gehe um acht zur Arbeit.', 'من ساعت هشت به سر کار می‌روم.'),
      ]),
      meaning(
        'کار کردن، روشن بودن',
        'Funktionieren oder in Betrieb sein.',
        [
          ex('Mein Computer geht nicht mehr.', 'رایانه‌ام دیگر کار نمی‌کند.'),
          ex('Die Maschine geht nur langsam.', 'دستگاه فقط کند کار می‌کند.'),
        ],
        { isMain: false },
      ),
    ],
  },
  {
    id: 'seed_word_8',
    lemma: 'besprechen',
    type: 'verb',
    cefrLevel: 'B1',
    isImportant: false,
    knownStatus: 'unknown',
    details: verb('besprechen', 'besprach', 'besprochen', 'haben'),
    sectionIds: ['seed_sec_4'],
    meanings: [
      meaning('بحث کردن، مذاکره کردن', 'Über etwas reden, um zu einer Entscheidung zu kommen.', [
        ex('Wir besprechen das Problem morgen.', 'ما فردا دربارهٔ مشکل صحبت می‌کنیم.'),
        ex(
          'Sie hat den Vertrag mit dem Chef besprochen.',
          'او قرارداد را با رئیسش مورد بحث قرار داد.',
        ),
      ]),
    ],
  },
  {
    id: 'seed_word_9',
    lemma: 'die Besprechung',
    type: 'noun',
    cefrLevel: 'B1',
    isImportant: false,
    knownStatus: 'unknown',
    details: noun('die', 'die Besprechungen', 'der Besprechung'),
    sectionIds: ['seed_sec_3'],
    meanings: [
      meaning('جلسه، نشست', 'Ein Treffen, bei dem über eine Sache gesprochen wird.', [
        ex('Die Besprechung dauert eine Stunde.', 'جلسه یک ساعت طول می‌کشد.'),
        ex('Ich habe um zehn eine Besprechung.', 'من ساعت ده جلسه دارم.'),
      ]),
    ],
  },
  {
    id: 'seed_word_10',
    lemma: 'pünktlich',
    type: 'adjective',
    cefrLevel: 'B2',
    isImportant: false,
    knownStatus: 'unknown',
    details: adjective('pünktlicher', 'am pünktlichsten', 'unpünktlich'),
    sectionIds: ['seed_sec_3'],
    meanings: [
      meaning('سر وقت، به‌موقع', 'Zur vereinbarten Zeit kommen oder etwas rechtzeitig tun.', [
        ex('Bitte kommen Sie pünktlich zur Arbeit.', 'لطفاً سر وقت به سر کار بیایید.'),
        ex('Der Zug ist immer sehr pünktlich.', 'قطار همیشه خیلی سر وقت است.'),
      ]),
    ],
  },
  {
    id: 'seed_word_11',
    lemma: 'Das ist mir Wurst.',
    type: 'phrase',
    cefrLevel: 'B2',
    isImportant: false,
    knownStatus: 'unknown',
    details: register(
      'informal',
      'Umgangssprachlich; bedeutet, dass einem etwas gleichgültig ist.',
    ),
    sectionIds: ['seed_sec_1'],
    meanings: [
      meaning('برایم فرقی ندارد', 'Ein umgangssprachlicher Ausdruck für „Es ist mir egal“.', [
        ex('Du kannst wählen, das ist mir Wurst.', 'می‌توانی انتخاب کنی، برایم فرقی ندارد.'),
        ex('Ob wir gehen oder bleiben, ist mir Wurst.', 'بریم یا بمانیم، برایم فرقی ندارد.'),
      ]),
    ],
  },
  {
    id: 'seed_word_12',
    lemma: 'leider',
    type: 'adverb',
    cefrLevel: 'A2',
    isImportant: false,
    knownStatus: 'unknown',
    details: register('neutral', 'Steht meistens am Satzanfang und leitet eine Missbilligung ein.'),
    sectionIds: ['seed_sec_6'],
    meanings: [
      meaning('متأسفانه', 'Man benutzt es, um auszudrücken, dass man etwas bedauert.', [
        ex('Leider kann ich heute nicht kommen.', 'متأسفانه امروز نمی‌توانم بیایم.'),
        ex('Das ist leider nicht möglich.', 'متأسفانه این ممکن نیست.'),
      ]),
    ],
  },
]
