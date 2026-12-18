import { describe, expect, it } from "vitest";
import { evaluate, mcnamaraExpected, type Landmarks } from "./ceph/analyses";
import { archSpace, bolton, carey, mixedDentition, predictCanPremolars, classifyDiscrepancy, headPlateCorrection, howes, targetFMIA } from "./space";
import { catmullRom, polylineLength, smoothCurveLength } from "./geometry";
import { analyse } from "./derive";
import { diagnose } from "./diagnosis";
import { emptyVisit, type Patient } from "./types";
import { toCsv } from "./export";
import { applyPt, commitEdit, commitRestore, invert, opMatrix, opsMatrix } from "./imageEdit";
import { cephSanity } from "./ceph/sanity";
import { cephContours } from "./ceph/overlay";
import { FRONTAL_MEASURES, PROFILE_MEASURES, evaluateFace } from "./face";
import { MEASURES } from "./ceph/analyses";
import { HAS_MEASURE_LINES, measureLines } from "./measureLines";
import { fitArchForms, localCurve } from "./archForm";
import { MOLAR_TO_MOLAR } from "./teeth";

const rad = (d: number) => (d * Math.PI) / 180;
const fromN = (deg: number, r: number) => ({ x: 70 + Math.cos(rad(deg)) * r, y: Math.sin(rad(deg)) * r });

/** Synthetic patient facing image-right with SN horizontal, SNA 82°, SNB 80°. */
function synthetic(): Landmarks {
  return {
    S: { x: 0, y: 0 },
    N: { x: 70, y: 0 },
    A: fromN(98, 50),
    B: fromN(100, 90),
    Po: { x: -20, y: 20 },
    Or: { x: 55, y: 20 },
    Go: { x: -10, y: 100 },
    Me: { x: 50, y: 130 },
    LIT: { x: 60, y: 95 },
    LIA: { x: 50, y: 120 },
    OPm: { x: 20, y: 85 },
    OPp: { x: 50, y: 85 },
  };
}

describe("cephalometric measures", () => {
  const res = evaluate({ lm: synthetic(), mmPerPx: 1, sex: "female", ageYears: 16 });
  const v = Object.fromEntries(res.map((r) => [r.def.id, r.value]));

  it("computes SNA, SNB and ANB", () => {
    expect(v.SNA).toBeCloseTo(82, 5);
    expect(v.SNB).toBeCloseTo(80, 5);
    expect(v.ANB).toBeCloseTo(2, 5);
  });

  it("computes FMA, IMPA and FMIA that sum to 180", () => {
    expect(v.FMA).toBeCloseTo(26.565, 2);
    expect(v.IMPA).toBeCloseTo(85.24, 1);
    expect(v.FMA! + v.IMPA! + v.FMIA!).toBeCloseTo(180, 5);
  });

  it("signs Wits positive when A projects ahead of B", () => {
    const A = synthetic().A!;
    const B = synthetic().B!;
    expect(v.Wits).toBeCloseTo(A.x - B.x, 5);
    expect(v.Wits!).toBeGreaterThan(0);
  });

  it("flags mm measures as needing calibration when no scale", () => {
    const r = evaluate({ lm: synthetic(), mmPerPx: null, sex: "female", ageYears: 16 });
    expect(r.find((x) => x.def.id === "Wits")!.needsCalibration).toBe(true);
    expect(r.find((x) => x.def.id === "ANB")!.value).not.toBeNull();
  });

  it("mirrors correctly for a patient facing image-left", () => {
    const lm = synthetic();
    const mirrored: Landmarks = Object.fromEntries(Object.entries(lm).map(([k, p]) => [k, { x: -p!.x, y: p!.y }]));
    const r = evaluate({ lm: mirrored, mmPerPx: 1, sex: "female", ageYears: 16 });
    const mv = Object.fromEntries(r.map((x) => [x.def.id, x.value]));
    for (const id of ["SNA", "ANB", "FMA", "IMPA", "Wits"]) expect(mv[id]).toBeCloseTo(v[id]!, 5);
  });

  it("interpolates McNamara norms", () => {
    expect(mcnamaraExpected(90).coGn).toBeCloseTo(114.5);
    expect(mcnamaraExpected(87.5).coGn).toBeCloseTo(110.5);
  });
});

describe("space analysis", () => {
  const widths: Record<number, number> = {
    16: 10, 15: 7, 14: 7, 13: 8, 12: 6.5, 11: 8.5, 21: 8.5, 22: 6.5, 23: 8, 24: 7, 25: 7, 26: 10,
    46: 11, 45: 7, 44: 7, 43: 7, 42: 6, 41: 5.4, 31: 5.4, 32: 6, 33: 7, 34: 7, 35: 7, 36: 11,
  };

  it("computes Bolton ratios", () => {
    const b = bolton(widths);
    expect(b.overall!.ratio).toBeCloseTo((86.8 / 94) * 100, 3);
    expect(b.anterior!.ratio).toBeCloseTo((36.8 / 46) * 100, 3);
    expect(b.anterior!.excessArch).toBe("lower");
  });

  it("computes arch discrepancy and severity", () => {
    const s = archSpace("upper", { widths, archPerimeter: 68 });
    expect(s.required).toBeCloseTo(74);
    expect(s.archDiscrepancy).toBeCloseTo(-6);
    expect(s.severity).toBe("moderate");
  });

  it("adds curve of Spee and Tweed correction to the lower arch", () => {
    const s = archSpace("lower", { widths, archPerimeter: 64.8, speeLeft: 2, speeRight: 2 }, { FMA: 25, FMIA: 58 });
    expect(s.items.map((i) => i.label)).toHaveLength(3);
    expect(s.total).toBeCloseTo(0 - 2 - 8, 5);
  });

  it("uses Merrifield FMIA targets", () => {
    expect(targetFMIA(25)).toBe(68);
    expect(targetFMIA(32)).toBe(65);
    expect(targetFMIA(18)).toBe(70);
    expect(headPlateCorrection(25, 68)).toBeCloseTo(0);
  });

  it("classifies discrepancies", () => {
    expect(classifyDiscrepancy(2)).toBe("spacing");
    expect(classifyDiscrepancy(-2)).toBe("mild");
    expect(classifyDiscrepancy(-6)).toBe("moderate");
    expect(classifyDiscrepancy(-12)).toBe("severe");
  });
});

describe("geometry", () => {
  it("smooth curve length is close to polyline length on a straight line", () => {
    const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }];
    expect(smoothCurveLength(pts)).toBeCloseTo(polylineLength(pts), 5);
    expect(catmullRom(pts).at(-1)).toEqual({ x: 20, y: 0 });
  });
});

describe("diagnosis", () => {
  const patient: Patient = { id: "p", name: "Test", sex: "female", ageAtCreation: 16, createdAt: "2026-01-01" };

  it("recommends extraction for severe crowding with protrusion", () => {
    const visit = emptyVisit("v", "p", "Initial records", "T0");
    visit.date = "2026-01-01";
    visit.clinical = { molarRight: "I", molarLeft: "I", overjet: 4, overbite: 2 };
    const w: Record<number, number> = {
      16: 10, 15: 7, 14: 7, 13: 8, 12: 6.5, 11: 8.5, 21: 8.5, 22: 6.5, 23: 8, 24: 7, 25: 7, 26: 10,
      46: 11, 45: 7, 44: 7, 43: 7, 42: 6, 41: 5.4, 31: 5.4, 32: 6, 33: 7, 34: 7, 35: 7, 36: 11,
    };
    for (const [t, v] of Object.entries(w)) {
      const arch = Number(t) < 30 ? visit.models.upper : visit.models.lower;
      arch.manualWidths[Number(t)] = v;
    }
    visit.models.upper.manualPerimeter = 62;
    visit.models.lower.manualPerimeter = 54;
    const a = analyse(patient, visit, { model: "x", normOverrides: {} });
    const d = diagnose(patient, visit, a);
    expect(a.upper.total).toBeCloseTo(-12);
    expect(d.decision).toBe("extraction");
    expect(d.options[0].teeth).toEqual([14, 24, 34, 44]);
    expect(d.angle).toBe("Maloklusi Angle Kelas I");
  });

  it("reports insufficient data on an empty visit", () => {
    const visit = emptyVisit("v", "p", "Initial records", "T0");
    const d = diagnose(patient, visit, analyse(patient, visit, { model: "x", normOverrides: {} }));
    expect(d.decision).toBe("insufficient data");
    expect(d.dataGaps.length).toBeGreaterThan(3);
  });
});

describe("norm presets", () => {
  it("applies the preset, then user overrides on top", async () => {
    const { effectiveNorms, normOrigin } = await import("./ceph/norms");
    const s = { model: "m", normPreset: "deutero-malay", normOverrides: { SNB: { mean: 81, sd: 3 } } };
    const n = effectiveNorms(s);
    expect(n.SNA.mean).toBeCloseTo(83.2);
    expect(n.SNB.mean).toBe(81);
    expect(normOrigin("SNA", s)).toBe("preset");
    expect(normOrigin("SNB", s)).toBe("override");
    expect(normOrigin("FMA", s)).toBe("default");
    expect(effectiveNorms({ model: "m", normOverrides: {} })).toEqual({});
  });
});

describe("Eastman norm set", () => {
  const patient: Patient = { id: "p", name: "Test", sex: "female", ageAtCreation: 16, createdAt: "2026-01-01" };
  // palatal plane tilted 8 degrees to SN
  const pp = { ANS: { x: 75, y: 45 }, PNS: { x: 75 - 50 * Math.cos(rad(8)), y: 45 - 50 * Math.sin(rad(8)) } };

  it("computes MMPA and the Eastman-corrected ANB", () => {
    const r = evaluate({ lm: { ...synthetic(), ...pp }, mmPerPx: 1, sex: "female", ageYears: 16 });
    const v = Object.fromEntries(r.map((x) => [x.def.id, x.value]));
    expect(v["SN-PP"]).toBeCloseTo(8, 5);
    expect(v["ANB-corr"]).toBeCloseTo(1.5, 5); // ANB 2, SNA 82: minus 0.5
    expect(v.MMPA).toBeCloseTo(v.FMA! - 8, 1); // FH is parallel to SN here
  });

  it("withholds the corrected ANB when SN to maxillary plane is outside 5-11 degrees", () => {
    const flat = { ANS: { x: 75, y: 45 }, PNS: { x: 25, y: 45 } };
    const r = evaluate({ lm: { ...synthetic(), ...flat }, mmPerPx: 1, sex: "female", ageYears: 16 });
    expect(r.find((x) => x.def.id === "ANB-corr")!.value).toBeNull();
  });

  it("classifies ANB 1 degree as Class I by default and Class III with Eastman", () => {
    const visit = emptyVisit("v", "p", "Initial records", "T0");
    visit.date = "2026-01-01";
    visit.ceph.landmarks = { ...synthetic(), ...pp, B: fromN(99, 90) };
    const def = diagnose(patient, visit, analyse(patient, visit, { model: "x", normOverrides: {} }));
    const east = diagnose(patient, visit, analyse(patient, visit, { model: "x", normPreset: "eastman", normOverrides: {} }));
    expect(def.skeletalClass).toBe("I");
    expect(east.skeletalClass).toBe("III");
    expect(east.skeletalText).toContain("ANB koreksi Eastman 0.5°");
  });

  it("uses McNamara adult Pog to N-perp norms", () => {
    const r = (sex: "female" | "male") =>
      evaluate({ lm: { ...synthetic(), Pog: { x: 60, y: 125 } }, mmPerPx: 1, sex, ageYears: 20 }).find((x) => x.def.id === "Pog-Nperp")!.norm;
    expect(r("female")).toEqual({ mean: -2, sd: 2 });
    expect(r("male")).toEqual({ mean: 0, sd: 2 });
  });
});

describe("Bolton IPR plan", () => {
  it("spreads a lower anterior excess over the anterior contacts within the caps", async () => {
    const { boltonPlans } = await import("./space");
    const w: Record<number, number> = { 13: 7.5, 12: 6.5, 11: 8.5, 21: 8.5, 22: 6.5, 23: 7.5, 43: 7, 42: 6.2, 41: 5.6, 31: 5.6, 32: 6.2, 33: 7 };
    const b = bolton(w);
    expect(b.anterior!.excessArch).toBe("lower");
    const plans = boltonPlans(w, b);
    const ant = plans.find((p) => p.part === "anterior")!;
    expect(ant.arch).toBe("lower");
    expect(ant.contacts.every((c) => c.mm <= 0.5)).toBe(true);
    expect(ant.iprTotal).toBeCloseTo(ant.excess, 0);
    expect(ant.residual).toBeLessThan(0.2);
  });

  it("suggests nothing for a balanced ratio", async () => {
    const { boltonPlans } = await import("./space");
    const w: Record<number, number> = { 13: 7.5, 12: 6.5, 11: 8.5, 21: 8.5, 22: 6.5, 23: 7.5, 43: 6.7, 42: 5.9, 41: 5.3, 31: 5.3, 32: 5.9, 33: 6.7 };
    expect(boltonPlans(w, bolton(w))).toEqual([]);
  });
});

describe("treatment simulation", () => {
  const lm: Landmarks = { ...synthetic(), UIT: { x: 75, y: 90 }, UIA: { x: 60, y: 60 } };

  it("bodily retraction moves tip and apex by the same amount along FH", async () => {
    const { simulate } = await import("./simulate");
    const out = simulate(lm, 0.5, { u1: -3, u1Mode: "bodily", l1: 0, l1Mode: "tip", upperLipRatio: 0.5, lowerLipRatio: 0.7 });
    expect(out.UIT!.x).toBeCloseTo(69, 5);
    expect(out.UIA!.x).toBeCloseTo(54, 5);
  });

  it("controlled tipping keeps the apex and moves the tip the planned distance", async () => {
    const { simulate } = await import("./simulate");
    const out = simulate(lm, 1, { u1: -4, u1Mode: "tip", l1: 2, l1Mode: "tip", upperLipRatio: 0.5, lowerLipRatio: 0.7 });
    expect(out.UIA).toEqual(lm.UIA);
    expect(out.UIT!.x - lm.UIT!.x).toBeCloseTo(-4, 3);
    expect(out.LIT!.x - lm.LIT!.x).toBeCloseTo(2, 3);
    const before = evaluate({ lm, mmPerPx: 1, sex: "female", ageYears: 16 }).find((r) => r.def.id === "IMPA")!.value!;
    const after = evaluate({ lm: out, mmPerPx: 1, sex: "female", ageYears: 16 }).find((r) => r.def.id === "IMPA")!.value!;
    expect(after).toBeGreaterThan(before);
  });
});

describe("occlusal photo scale", () => {
  const model = () => {
    const m = emptyVisit("v", "p", "Initial records", "T0").models.lower;
    // a lower arch traced at 10 px per mm of the average widths, molars foreshortened to half
    const widthsPx: Record<number, number> = { 46: 55, 45: 70, 44: 70, 43: 70, 42: 55, 41: 50, 31: 50, 32: 55, 33: 70, 34: 70, 35: 70, 36: 55 };
    let x = 0;
    for (const [t, w] of Object.entries(widthsPx)) {
      m.points[+t] = { m: { x, y: 0 }, d: { x: x + w, y: 0 } };
      x += w;
    }
    return m;
  };

  it("prefers a measured tooth, and estimates only when asked", async () => {
    const { archScale } = await import("./derive");
    const m = model();
    expect(archScale(m)).toBeNull();
    m.estimateScale = true;
    expect(archScale(m)!.source).toBe("estimate");
    m.refTooth = { tooth: 44, mm: 7.7 };
    const s = archScale(m)!;
    expect(s.source).toBe("tooth");
    expect(s.k).toBeCloseTo(0.11, 5);
  });

  it("flags foreshortened molars", async () => {
    const { perspectiveCheck } = await import("./derive");
    const c = perspectiveCheck(model(), "lower")!;
    expect(c.expected).toBeCloseTo(2.2, 5);
    expect(c.observed).toBeCloseTo(1.1, 5);
    expect(c.shortfall).toBeCloseTo(0.5, 5);
  });

  it("withholds Bolton when a width rests on an estimated scale", () => {
    const v = emptyVisit("v", "p", "Initial records", "T0");
    v.models.lower = model();
    v.models.lower.estimateScale = true;
    const a = analyse({ id: "p", name: "x", sex: "female", createdAt: "" } as Patient, v, { model: "m", normOverrides: {} });
    expect(a.bolton.blocked).toBeTruthy();
    expect(a.scaleSource.lower).toBe("estimate");
  });
});

describe("arch width", () => {
  it("returns nothing, without throwing, while only the first point is placed", async () => {
    const { archWidthMeasure } = await import("./derive");
    const { emptyArch } = await import("./types");
    const m = emptyArch();
    m.calibration = { p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, mm: 10 };
    m.widthPoints.canine = [{ x: 10, y: 10 }] as unknown as [{ x: number; y: number }, { x: number; y: number }];
    expect(archWidthMeasure(m, "canine")).toBeUndefined();
    m.widthPoints.canine = [{ x: 10, y: 10 }, { x: 260, y: 10 }];
    expect(archWidthMeasure(m, "canine")).toBeCloseTo(25);
  });
});

describe("mesiodistal segment sums", () => {
  it("sums 3-3, 4-4 and 6-6 and lists missing teeth", async () => {
    const { segmentSum, segmentTeeth } = await import("./teeth");
    expect(segmentTeeth("lower", 3)).toEqual([43, 42, 41, 31, 32, 33]);
    const w: Record<number, number> = { 13: 8, 12: 6.5, 11: 8.5, 21: 8.5, 22: 6.5, 23: 8, 14: 7, 24: 7 };
    expect(segmentSum(w, "upper", 3).sum).toBeCloseTo(46);
    expect(segmentSum(w, "upper", 4).sum).toBeCloseTo(60);
    expect(segmentSum(w, "upper", 6)).toEqual({ sum: null, missing: [16, 15, 25, 26] });
  });
});

describe("AI panoramic reading", () => {
  it("maps conditions to a chart status and lists them in the problem list", async () => {
    const { chartStatus } = await import("./pano");
    expect(chartStatus(["filling", "root canal treatment"])).toBe("root-treated");
    expect(chartStatus(["open apex"])).toBeNull();
    const patient: Patient = { id: "p", name: "T", sex: "female", ageAtCreation: 16, createdAt: "2026-01-01" };
    const visit = emptyVisit("v", "p", "Initial records", "T0");
    visit.pano.ai = {
      teeth: [
        { tooth: 36, conditions: ["periapical lesion", "root canal treatment"], note: "", confidence: "medium" },
        { tooth: 38, conditions: ["impacted", "open apex"], note: "", confidence: "low" },
      ],
      general: "Kondilus simetris.",
      createdAt: "2026-01-01",
      model: "m",
    };
    const d = diagnose(patient, visit, analyse(patient, visit, { model: "x", normOverrides: {} }));
    const texts = d.findings.filter((f) => f.domain === "Radiographic").map((f) => f.text);
    expect(texts.some((t) => t.startsWith("Lesi periapikal") && t.includes("36"))).toBe(true);
    expect(texts.some((t) => t.startsWith("Apeks belum menutup"))).toBe(false); // third molar: normal development
    expect(texts).toContain("Temuan umum AI: Kondilus simetris.");
  });
});

describe("Howes and Carey", () => {
  const widths: Record<number, number> = { 16: 10, 15: 7, 14: 7, 13: 8, 12: 6.5, 11: 8.5, 21: 8.5, 22: 6.5, 23: 8, 24: 7, 25: 7, 26: 10 };

  it("computes Howes indices against the 6–6 tooth material", () => {
    const h = howes(widths, "upper", 40, 33)!;
    expect(h.toothMaterial).toBeCloseTo(94);
    expect(h.premolarIndex).toBeCloseTo((40 / 94) * 100, 5);
    expect(h.basalIndex).toBeCloseTo((33 / 94) * 100, 5);
    expect(h.verdict).toBe("extraction");
    expect(howes(widths, "upper", 40, 38)!.verdict).toBe("borderline");
    expect(howes(widths, "upper", 40, 42)!.verdict).toBe("adequate");
  });

  it("needs every tooth from 6 to 6 and leaves the verdict open without a basal width", () => {
    expect(howes({ ...widths, 26: undefined as unknown as number }, "upper", 40, 40)).toBeNull();
    expect(howes(widths, "upper", 40)!.verdict).toBeUndefined();
  });

  it("bands Carey by the lower crowding", () => {
    expect(carey(1)!.band).toBe("none");
    expect(carey(-2)!.band).toBe("ipr");
    expect(carey(-4)!.band).toBe("second-premolar");
    expect(carey(-6)!.band).toBe("first-premolar");
    expect(carey(null)).toBeNull();
  });
});

describe("landmarks marked not visible", () => {
  it("reports skipped measures as hidden rather than merely missing", () => {
    const lm = synthetic();
    delete lm.A;
    const res = evaluate({ lm, mmPerPx: 1, sex: "female", ageYears: 16, notVisible: ["A"] });
    const sna = res.find((r) => r.def.id === "SNA")!;
    expect(sna.value).toBeNull();
    expect(sna.hidden).toEqual(["A"]);
    const snb = res.find((r) => r.def.id === "SNB")!;
    expect(snb.hidden).toEqual([]);
  });
});

describe("CSV export", () => {
  it("uses semicolons and decimal commas for Indonesian Excel", () => {
    const s = toCsv([["SNA", 82.456, "°"], ["a;b", null]], "id");
    expect(s.startsWith("\uFEFFsep=;\r\n")).toBe(true);
    expect(s).toContain("SNA;82,46;°");
    expect(s).toContain('"a;b";');
  });

  it("uses commas and decimal points for international Excel", () => {
    expect(toCsv([["SNA", 82.5]], "intl")).toContain("SNA,82.5");
  });
});

describe("face photo analysis", () => {
  const visitWith = (profile: Record<string, { x: number; y: number }>, frontal: Record<string, { x: number; y: number }> = {}) => {
    const v = emptyVisit("v", "p", "Initial records", "T0");
    v.face = { profile: { landmarks: profile, calibration: {} }, frontal: { landmarks: frontal, calibration: { p1: { x: 0, y: 0 }, p2: { x: 10, y: 0 }, mm: 10 } } };
    return v;
  };

  it("measures the nasolabial angle and convexity on a right-facing profile", () => {
    const v = visitWith({ Cm: { x: 20, y: -5 }, Sn: { x: 0, y: 0 }, Ls: { x: 2, y: 20 }, Gs: { x: -5, y: -80 }, Pgs: { x: -5, y: 80 }, Prn: { x: 30, y: -15 } });
    const r = Object.fromEntries(evaluateFace(v, "profile", "female", 16).map((x) => [x.def.id, x.value]));
    expect(r["F-NLA"]).toBeGreaterThan(90);
    expect(r["F-NLA"]).toBeLessThan(110);
    expect(r["F-Convexity"]).toBeGreaterThan(0);
    // millimetre measures wait for a scale
    expect(r["F-UL-E"]).toBeNull();
  });

  it("signs the convexity negative for a concave profile, and mirrors for a left-facing photo", () => {
    const right = visitWith({ Gs: { x: 0, y: -80 }, Sn: { x: -5, y: 0 }, Pgs: { x: 0, y: 80 }, Prn: { x: 25, y: -15 } });
    const left = visitWith({ Gs: { x: 0, y: -80 }, Sn: { x: 5, y: 0 }, Pgs: { x: 0, y: 80 }, Prn: { x: -25, y: -15 } });
    const conv = (v: ReturnType<typeof visitWith>) => evaluateFace(v, "profile", "female", 16).find((x) => x.def.id === "F-Convexity")!.value!;
    expect(conv(right)).toBeLessThan(0);
    expect(conv(left)).toBeCloseTo(conv(right), 6);
  });

  it("measures chin deviation toward the patient's left as positive", () => {
    const v = visitWith({}, { EnR: { x: 40, y: 0 }, EnL: { x: 60, y: 0 }, ExR: { x: 20, y: 0 }, ExL: { x: 80, y: 0 }, Mes: { x: 53, y: 120 } });
    const chin = evaluateFace(v, "frontal", "female", 16).find((x) => x.def.id === "F-Chin")!;
    expect(chin.value).toBeCloseTo(3, 6);
    expect(chin.direction).toBe("high");
  });
});

describe("landmark sanity check", () => {
  it("passes a plausible tracing and flags swapped incisor apex and tip", () => {
    const lm = synthetic();
    expect(cephSanity(lm, 1).filter((w) => w.ids.includes("LIA"))).toEqual([]);
    const swapped = { ...lm, LIT: lm.LIA, LIA: lm.LIT };
    expect(cephSanity(swapped, null).some((w) => w.ids.includes("LIA") && /tertukar/.test(w.text))).toBe(true);
  });

  it("flags Or behind Po and an implausible S–N length", () => {
    const lm = { ...synthetic(), Or: { x: -40, y: 20 } };
    expect(cephSanity(lm, null).some((w) => w.ids[0] === "Or")).toBe(true);
    expect(cephSanity(synthetic(), 0.5).some((w) => /S–N/.test(w.text))).toBe(true);
  });
});

describe("anatomical contours", () => {
  it("draws the mandible, incisor and soft tissue only from placed points", () => {
    const c = cephContours(synthetic(), 1);
    expect(c.some((x) => x.kind === "bone")).toBe(true);
    expect(c.some((x) => x.kind === "tooth")).toBe(true);
    expect(c.some((x) => x.kind === "soft")).toBe(false);
    expect(cephContours({}, null)).toEqual([]);
  });
});

describe("image edits", () => {
  const close = (p: { x: number; y: number }, x: number, y: number) => {
    expect(p.x).toBeCloseTo(x, 6);
    expect(p.y).toBeCloseTo(y, 6);
  };

  it("rotates a point with the image and keeps it inside the new frame", () => {
    const r = opMatrix({ kind: "rotate-cw" }, 400, 300);
    expect([r.w, r.h]).toEqual([300, 400]);
    close(applyPt(r.m, { x: 0, y: 0 }), 300, 0);
    close(applyPt(r.m, { x: 400, y: 300 }), 0, 400);
  });

  it("undoes a chain of edits with the inverse", () => {
    const r = opsMatrix([{ kind: "rotate-ccw" }, { kind: "flip-h" }, { kind: "straighten", deg: 7 }], 400, 300);
    const p = { x: 123, y: 45 };
    close(applyPt(invert(r.m), applyPt(r.m, p)), 123, 45);
  });

  it("keeps the centre in the centre when straightening", () => {
    const r = opMatrix({ kind: "straighten", deg: -10 }, 400, 300);
    close(applyPt(r.m, { x: 200, y: 150 }), r.w / 2, r.h / 2);
  });

  it("moves the traced points and restores them", () => {
    const v = emptyVisit("v", "p", "Initial records", "T0");
    v.images.push({ id: "a", kind: "ceph", name: "c", width: 400, height: 300, addedAt: "" });
    v.ceph.landmarks.S = { x: 100, y: 50 };
    const r = opMatrix({ kind: "flip-h" }, 400, 300);
    commitEdit(v, v.images[0], "b", r.m, r.m, r.w, r.h);
    expect(v.ceph.imageId).toBe("b");
    close(v.ceph.landmarks.S, 300, 50);
    commitRestore(v, v.images[0]);
    expect(v.ceph.imageId).toBe("a");
    close(v.ceph.landmarks.S, 100, 50);
  });
});

describe("mixed dentition", () => {
  it("predicts with Tanaka–Johnston and the Moyers 75% table", () => {
    expect(predictCanPremolars(22, "upper", "tanaka")).toBeCloseTo(22);
    expect(predictCanPremolars(22, "lower", "tanaka")).toBeCloseTo(21.5);
    expect(predictCanPremolars(22, "upper", "moyers")).toBeCloseTo(22.0);
    expect(predictCanPremolars(22.25, "lower", "moyers")).toBeCloseTo(21.75);
    expect(predictCanPremolars(31, "lower", "moyers")).toBeNull();
  });

  it("adds the measured incisors and both predicted sides", () => {
    const w = { 31: 5.5, 32: 6, 41: 5.5, 42: 6, 11: 8.5, 12: 7, 21: 8.5, 22: 7 };
    const r = mixedDentition(w, "tanaka", { upper: 76, lower: 64 })!;
    expect(r.lowerIncisorSum).toBeCloseTo(23);
    expect(r.upper!.required).toBeCloseTo(31 + 2 * 22.5);
    expect(r.lower!.discrepancy).toBeCloseTo(64 - (23 + 2 * 22));
  });
});

describe("measurement lines on the image", () => {
  it("every ceph and face measure has a drawing", () => {
    const missing = [...MEASURES, ...PROFILE_MEASURES, ...FRONTAL_MEASURES].filter((m) => !HAS_MEASURE_LINES(m.id)).map((m) => m.id);
    expect(missing).toEqual([]);
  });
  it("draws SNA through S, N and A, and a dashed perpendicular for U1–NA mm", () => {
    const lm: Landmarks = { ...synthetic(), UIT: { x: 90, y: 70 } };
    const sna = measureLines("SNA", lm);
    expect(sna).toHaveLength(2);
    expect(sna[0].a).toEqual(lm.S);
    const u1 = measureLines("U1-NA-mm", lm);
    expect(u1.some((l) => l.dashed)).toBe(true);
  });
  it("leaves out pieces whose landmarks are missing", () => {
    expect(measureLines("SNA", { S: { x: 0, y: 0 }, N: { x: 70, y: 0 } })).toHaveLength(1);
  });
});

describe("arch form fit", () => {
  /** 24 contact points spaced evenly along a form, rotated and moved, as traced 16 to 26 */
  const traced = (curve: { x: number; y: number }[]) => {
    const cum = [0];
    for (let i = 1; i < curve.length; i++) cum.push(cum[i - 1] + Math.hypot(curve[i].x - curve[i - 1].x, curve[i].y - curve[i - 1].y));
    const L = cum[cum.length - 1];
    const pts = Array.from({ length: 24 }, (_, k) => {
      const s = (L * (k + 0.5)) / 24;
      const i = Math.max(1, cum.findIndex((c) => c >= s));
      const f = (s - cum[i - 1]) / (cum[i] - cum[i - 1]);
      const p = { x: curve[i - 1].x + f * (curve[i].x - curve[i - 1].x), y: curve[i - 1].y + f * (curve[i].y - curve[i - 1].y) };
      return { x: 500 + p.x * Math.cos(0.3) - p.y * Math.sin(0.3), y: 400 + p.x * Math.sin(0.3) + p.y * Math.cos(0.3) };
    });
    const rec: Record<number, { m: { x: number; y: number }; d: { x: number; y: number } }> = {};
    // right side runs distal to mesial along the arch, left side mesial to distal
    MOLAR_TO_MOLAR.upper.forEach((t, i) => (rec[t] = i < 6 ? { d: pts[2 * i], m: pts[2 * i + 1] } : { m: pts[2 * i], d: pts[2 * i + 1] }));
    return rec;
  };
  for (const shape of ["catenary", "square", "tapered"] as const) {
    it(`recognises a ${shape} arch`, () => {
      const r = fitArchForms("upper", traced(localCurve(shape, 200, 260)), 0.1)!;
      expect(r.best).toBe(shape);
      expect(r.fits.find((f) => f.id === shape)!.meanMm!).toBeLessThan(0.1);
    });
  }
  it("needs both first molars and a central incisor", () => {
    expect(fitArchForms("upper", { 11: { m: { x: 0, y: 0 } } }, 0.1)).toBeNull();
  });
});
