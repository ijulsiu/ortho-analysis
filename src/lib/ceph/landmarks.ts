export type LandmarkGroup = "Cranial base" | "Maxilla" | "Mandible" | "Dental" | "Soft tissue";

export const LANDMARK_GROUP_LABEL: Record<LandmarkGroup, string> = {
  "Cranial base": "Basis kranii",
  Maxilla: "Maksila",
  Mandible: "Mandibula",
  Dental: "Gigi",
  "Soft tissue": "Jaringan lunak",
};

export interface LandmarkDef {
  id: string;
  name: string;
  group: LandmarkGroup;
  hint: string;
}

/**
 * Landmark set used by the Steiner, Downs, Tweed, McNamara, Jarabak, Wits and soft tissue analyses.
 * Order is the suggested tracing order.
 */
export const LANDMARKS: LandmarkDef[] = [
  { id: "S", name: "Sella", group: "Cranial base", hint: "Titik tengah geometris fossa pituitaria (sella turcica)." },
  { id: "N", name: "Nasion", group: "Cranial base", hint: "Titik paling anterior sutura frontonasalis." },
  { id: "Po", name: "Porion", group: "Cranial base", hint: "Titik paling superior meatus akustikus eksternus (porion anatomis)." },
  { id: "Or", name: "Orbitale", group: "Cranial base", hint: "Titik terendah pada tepi inferior orbita." },
  { id: "Ba", name: "Basion", group: "Cranial base", hint: "Titik paling anterior-inferior pada tepi foramen magnum." },
  { id: "Ar", name: "Articulare", group: "Cranial base", hint: "Perpotongan tepi posterior ramus dengan tepi inferior basis kranii." },
  { id: "Co", name: "Condylion", group: "Mandible", hint: "Titik paling posterior-superior pada kepala kondilus." },
  { id: "ANS", name: "Spina nasalis anterior", group: "Maxilla", hint: "Ujung spina nasalis anterior." },
  { id: "PNS", name: "Spina nasalis posterior", group: "Maxilla", hint: "Ujung spina posterior tulang palatina." },
  { id: "A", name: "Titik A (Subspinale)", group: "Maxilla", hint: "Titik terdalam pada cekungan anterior maksila antara ANS dan prosthion." },
  { id: "B", name: "Titik B (Supramentale)", group: "Mandible", hint: "Titik terdalam pada cekungan anterior simfisis mandibula." },
  { id: "Pog", name: "Pogonion", group: "Mandible", hint: "Titik paling anterior dagu tulang." },
  { id: "Gn", name: "Gnathion", group: "Mandible", hint: "Titik tengah antara Pogonion dan Menton pada kontur simfisis." },
  { id: "Me", name: "Menton", group: "Mandible", hint: "Titik terendah pada kontur simfisis." },
  { id: "Go", name: "Gonion", group: "Mandible", hint: "Titik paling posterior-inferior pada sudut mandibula (bagi dua sudut garis singgung ramus dan bidang mandibula)." },
  { id: "UIT", name: "Ujung insisif atas", group: "Dental", hint: "Tepi insisal insisif sentral atas yang paling prominen." },
  { id: "UIA", name: "Apeks insisif atas", group: "Dental", hint: "Apeks akar insisif sentral atas yang sama." },
  { id: "LIT", name: "Ujung insisif bawah", group: "Dental", hint: "Tepi insisal insisif sentral bawah yang paling prominen." },
  { id: "LIA", name: "Apeks insisif bawah", group: "Dental", hint: "Apeks akar insisif sentral bawah yang sama." },
  { id: "U6", name: "Tonjol mesial molar pertama atas", group: "Dental", hint: "Ujung tonjol mesiobukal molar pertama atas." },
  { id: "L6", name: "Tonjol mesial molar pertama bawah", group: "Dental", hint: "Ujung tonjol mesiobukal molar pertama bawah." },
  { id: "OPm", name: "Bidang oklusal, molar", group: "Dental", hint: "Titik tengah tumpang tindih tonjol molar pertama (bidang oklusal fungsional, titik posterior)." },
  { id: "OPp", name: "Bidang oklusal, premolar", group: "Dental", hint: "Titik tengah tumpang tindih tonjol premolar (bidang oklusal fungsional, titik anterior)." },
  { id: "Gs", name: "Glabela jaringan lunak", group: "Soft tissue", hint: "Titik paling menonjol dahi jaringan lunak." },
  { id: "Prn", name: "Pronasale", group: "Soft tissue", hint: "Titik paling anterior ujung hidung." },
  { id: "Cm", name: "Kolumela", group: "Soft tissue", hint: "Titik paling anterior pada kolumela hidung." },
  { id: "Sn", name: "Subnasale", group: "Soft tissue", hint: "Pertemuan kolumela dan bibir atas." },
  { id: "Ls", name: "Labrale superius", group: "Soft tissue", hint: "Titik paling anterior bibir atas." },
  { id: "Stm", name: "Stomion", group: "Soft tissue", hint: "Titik kontak bibir atas dan bawah (titik tengah celah bila tidak kompeten)." },
  { id: "Li", name: "Labrale inferius", group: "Soft tissue", hint: "Titik paling anterior bibir bawah." },
  { id: "Sm", name: "B jaringan lunak", group: "Soft tissue", hint: "Titik terdalam sulkus mentolabialis." },
  { id: "Pgs", name: "Pogonion jaringan lunak", group: "Soft tissue", hint: "Titik paling anterior dagu jaringan lunak." },
  { id: "Mes", name: "Menton jaringan lunak", group: "Soft tissue", hint: "Titik terendah pada kontur dagu jaringan lunak." },
];

export const LANDMARK_BY_ID: Record<string, LandmarkDef> = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));

/** Lines drawn over the tracing. Each entry is [from, to, label]. */
export const TRACING_LINES: [string, string, string][] = [
  ["S", "N", "SN"],
  ["Po", "Or", "FH"],
  ["N", "A", "NA"],
  ["N", "B", "NB"],
  ["N", "Pog", "Bidang fasial"],
  ["Go", "Me", "Bidang mandibula"],
  ["ANS", "PNS", "Bidang palatal"],
  ["OPm", "OPp", "Bidang oklusal"],
  ["UIA", "UIT", "Sumbu U1"],
  ["LIA", "LIT", "Sumbu L1"],
  ["S", "Gn", "Sumbu Y"],
  ["Prn", "Pgs", "E-line"],
  ["Ar", "Go", "Ramus"],
  ["S", "Ar", ""],
  ["Co", "A", ""],
  ["Co", "Gn", ""],
];
