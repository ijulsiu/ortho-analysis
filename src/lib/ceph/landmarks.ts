export type LandmarkGroup = "Cranial base" | "Maxilla" | "Mandible" | "Dental" | "Soft tissue";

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
  { id: "S", name: "Sella", group: "Cranial base", hint: "Geometric centre of the pituitary fossa (sella turcica)." },
  { id: "N", name: "Nasion", group: "Cranial base", hint: "Most anterior point of the frontonasal suture." },
  { id: "Po", name: "Porion", group: "Cranial base", hint: "Most superior point of the external auditory meatus (anatomical porion)." },
  { id: "Or", name: "Orbitale", group: "Cranial base", hint: "Lowest point on the inferior margin of the orbit." },
  { id: "Ba", name: "Basion", group: "Cranial base", hint: "Most anterior-inferior point on the margin of foramen magnum." },
  { id: "Ar", name: "Articulare", group: "Cranial base", hint: "Intersection of the posterior border of the ramus with the inferior border of the cranial base." },
  { id: "Co", name: "Condylion", group: "Mandible", hint: "Most posterior-superior point on the head of the condyle." },
  { id: "ANS", name: "Anterior nasal spine", group: "Maxilla", hint: "Tip of the anterior nasal spine." },
  { id: "PNS", name: "Posterior nasal spine", group: "Maxilla", hint: "Tip of the posterior spine of the palatine bone." },
  { id: "A", name: "Point A (Subspinale)", group: "Maxilla", hint: "Deepest point on the anterior concavity of the maxilla between ANS and prosthion." },
  { id: "B", name: "Point B (Supramentale)", group: "Mandible", hint: "Deepest point on the anterior concavity of the mandibular symphysis." },
  { id: "Pog", name: "Pogonion", group: "Mandible", hint: "Most anterior point of the bony chin." },
  { id: "Gn", name: "Gnathion", group: "Mandible", hint: "Midpoint between Pogonion and Menton on the symphysis outline." },
  { id: "Me", name: "Menton", group: "Mandible", hint: "Lowest point on the symphyseal outline." },
  { id: "Go", name: "Gonion", group: "Mandible", hint: "Most posterior-inferior point at the angle of the mandible (bisect the ramus and mandibular plane tangents)." },
  { id: "UIT", name: "Upper incisor tip", group: "Dental", hint: "Incisal edge of the most prominent maxillary central incisor." },
  { id: "UIA", name: "Upper incisor apex", group: "Dental", hint: "Root apex of the same maxillary central incisor." },
  { id: "LIT", name: "Lower incisor tip", group: "Dental", hint: "Incisal edge of the most prominent mandibular central incisor." },
  { id: "LIA", name: "Lower incisor apex", group: "Dental", hint: "Root apex of the same mandibular central incisor." },
  { id: "U6", name: "Upper first molar mesial cusp", group: "Dental", hint: "Mesiobuccal cusp tip of the maxillary first molar." },
  { id: "L6", name: "Lower first molar mesial cusp", group: "Dental", hint: "Mesiobuccal cusp tip of the mandibular first molar." },
  { id: "OPm", name: "Occlusal plane, molar", group: "Dental", hint: "Midpoint of the first molar cusp overlap (functional occlusal plane, posterior point)." },
  { id: "OPp", name: "Occlusal plane, premolar", group: "Dental", hint: "Midpoint of the premolar cusp overlap (functional occlusal plane, anterior point)." },
  { id: "Gs", name: "Soft tissue glabella", group: "Soft tissue", hint: "Most prominent point of the soft tissue forehead." },
  { id: "Prn", name: "Pronasale", group: "Soft tissue", hint: "Most anterior point of the nose tip." },
  { id: "Cm", name: "Columella", group: "Soft tissue", hint: "Most anterior point on the columella of the nose." },
  { id: "Sn", name: "Subnasale", group: "Soft tissue", hint: "Junction of the columella and the upper lip." },
  { id: "Ls", name: "Labrale superius", group: "Soft tissue", hint: "Most anterior point of the upper lip." },
  { id: "Stm", name: "Stomion", group: "Soft tissue", hint: "Contact point of the upper and lower lips (midpoint of the gap if incompetent)." },
  { id: "Li", name: "Labrale inferius", group: "Soft tissue", hint: "Most anterior point of the lower lip." },
  { id: "Sm", name: "Soft tissue B", group: "Soft tissue", hint: "Deepest point of the mentolabial sulcus." },
  { id: "Pgs", name: "Soft tissue pogonion", group: "Soft tissue", hint: "Most anterior point of the soft tissue chin." },
  { id: "Mes", name: "Soft tissue menton", group: "Soft tissue", hint: "Lowest point on the soft tissue chin outline." },
];

export const LANDMARK_BY_ID: Record<string, LandmarkDef> = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));

/** Lines drawn over the tracing. Each entry is [from, to, label]. */
export const TRACING_LINES: [string, string, string][] = [
  ["S", "N", "SN"],
  ["Po", "Or", "FH"],
  ["N", "A", "NA"],
  ["N", "B", "NB"],
  ["N", "Pog", "Facial plane"],
  ["Go", "Me", "Mandibular plane"],
  ["ANS", "PNS", "Palatal plane"],
  ["OPm", "OPp", "Occlusal plane"],
  ["UIA", "UIT", "U1 axis"],
  ["LIA", "LIT", "L1 axis"],
  ["S", "Gn", "Y-axis"],
  ["Prn", "Pgs", "E-line"],
  ["Ar", "Go", "Ramus"],
  ["S", "Ar", ""],
  ["Co", "A", ""],
  ["Co", "Gn", ""],
];
