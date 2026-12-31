// A small file as somebody would write it by hand, with a few mistakes on purpose, and the empty one to fill. The browser makes both.
import type { Language } from "@/i18n/texts.ts";

const SAMPLE = {
  it: `codice;nome;espansione;lingua;condizione;versione;quantità;prezzo pagato;data;come
DPYG-IT001;Mago Nero;;it;NM;1a edizione;1;8,50;14/02/2025;acquisto
MEW 199;Charizard-ex;151;it;MT;;1;290,00;03/10/2026;acquisto
MEW 25;Pikachu;151;italiano;Near Mint;reverse;4;;10/01/2026;bustina
HOB 247;The Arkenstone;The Hobbit;en;NM;foil;2;88,50;20/08/2026;acquisto
RA05-037;Albion the Sanctifire Dragon;;it;NM;;1;;15/05/2026;scambio
;Sephiroth, Planet's Heir;Final Fantasy;en;NM;;1;;;regalo
LOB-070;Mago Nero;;it;EX;;1;12,00;01/06/2026;acquisto
LOB-999;;;it;NM;;1;;;
;Mewtwo;Set Base;it;GD;;1;;;scambio
DLR 1;Heracross;Dominio Delta;it;NM;;due;;10/11/2026;bustina
FIN 86;Y'shtola Rhul;Final Fantasy;en;NM;;1;4,50;14/02/NEXT;acquisto
ECL 110;;;en;ottima;;1;;;
MEW 151;Mew-ex;151;it;NM;;2;;;
`,
  en: `code,name,set,language,condition,version,quantity,price paid,date,source
DPYG-EN001,Dark Magician,,en,NM,1st edition,1,8.50,2025-02-14,purchase
MEW 199,Charizard ex,151,en,MT,,1,290.00,2026-10-03,purchase
MEW 25,Pikachu,151,English,Near Mint,reverse,4,,2026-01-10,pack
HOB 247,The Arkenstone,The Hobbit,en,NM,foil,2,88.50,2026-08-20,purchase
RA05-037,Albion the Sanctifire Dragon,,en,NM,,1,,2026-05-15,trade
,"Sephiroth, Planet's Heir",Final Fantasy,en,NM,,1,,,gift
LOB-070,Dark Magician,,en,EX,,1,12.00,2026-06-01,purchase
LOB-999,,,en,NM,,1,,,
,Mewtwo,Base Set,en,GD,,1,,,trade
DLR 1,Heracross,Delta Reign,en,NM,,two,,2026-11-10,pack
FIN 86,Y'shtola Rhul,Final Fantasy,en,NM,,1,4.50,NEXT-02-14,purchase
ECL 110,,,en,great,,1,,,
MEW 151,Mew ex,151,en,NM,,2,,,
`,
} as const satisfies Record<Language, string>;

/** One of its dates is always after today. */
export const sampleIn = (language: Language, today: string) => SAMPLE[language].replace("NEXT", String(Number(today.slice(0, 4)) + 1));
/** Only the names of the columns. */
export const templateIn = (language: Language) => SAMPLE[language].slice(0, SAMPLE[language].indexOf("\n") + 1);
/** What the empty box shows. */
export const linesIn = (language: Language) => SAMPLE[language].split("\n").slice(0, 3).join("\n");
