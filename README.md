# Ortho Analysis

The interface is in Bahasa Indonesia.

A browser app for orthodontic records: cephalometric tracing, tooth size and space analysis, clinical exam, panoramic charting, a rule-based diagnosis with extraction suggestions, and progress tracking across visits.

It is decision support. Every landmark, measurement and suggestion needs the treating orthodontist's review.

## Quick start (no install)

Download `release/ortho-analysis.html` and double-click it. It opens in your browser and works offline; use Chrome or Edge. Your records are saved in that browser, so export a backup from **Pengaturan & cadangan** now and then.

Desktop shortcut with the app icon (`release/icon/`):

- **Windows**: right-click `ortho-analysis.html`, **Send to > Desktop (create shortcut)**. Right-click the new shortcut, **Properties > Change Icon… > Browse**, and pick `ortho-analysis.ico`. Keep the `.ico` file in a folder you will not delete.
- **Chrome or Edge, any system**: open the app, then menu **Cast, save and share > Create shortcut** (Chrome) or **Apps > Install this site as an app** (Edge). The shortcut takes the icon from the page.
- **macOS**: open `ortho-analysis.png` in Preview, **Edit > Copy**; select the HTML file or its alias, **File > Get Info**, click the small icon at the top left and **Edit > Paste**.

## Run it from source

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/, open with any static host
npm test
npm run build:single   # rebuilds release/ortho-analysis.html
```

## Where the data lives

Everything stays in the browser that opens the app (IndexedDB). Nothing is uploaded unless you use an AI feature. Use **Pengaturan & cadangan** to export a JSON backup (images included) and to restore it on another machine. The backup does not contain the API key. The header shows when the record was last saved; the sidebar warns when no backup has been made in 7 days.

## Workflow for one patient

1. **Pasien baru**: name, sex, date of birth (or age).
2. **Data & foto**: upload the cephalogram, panoramic, intraoral and extraoral photos. Set each image's type. **Putar / luruskan** under a thumbnail rotates by 90°, mirrors, or straightens up to ±15° against a grid. Points already traced on the image move with it, and **Kembalikan asli** returns the original upload.
3. **Sefalometri**: calibrate on the ruler (click two marks, type the distance), then place the 33 landmarks. The list shows which are missing; click a landmark to re-place it. Drag a point to adjust it, arrow keys nudge the selected point.
The tabs are grouped in working order: Rekam (records, clinical exam), Tracing (ceph, face photos, tooth sizes, pano) and Hasil (diagnosis, simulation, progress), with a progress count after the tracing tabs. A light, dark (for dim rooms) or system theme is chosen at the bottom of the sidebar; reports always print light. Batalkan titik in the image toolbar (or Ctrl+Z / Cmd+Z) removes the last placed point and restores what was there before. Every tracing point has a guide: hover a landmark, tooth or mode to see a schematic with the point marked and how to find it.

While placing points a magnifier shows the area under the cursor at 4×. Keys: N / P next or previous point, Space + drag to pan, H hide or show lines, M magnifier on or off, ? list of shortcuts. A landmark that cannot be seen on the image can be marked **tidak terlihat**: the measures that need it are skipped and named in the diagnosis.

**Kontur** in the image toolbar draws the mandible, maxilla, incisors, first molars and soft tissue profile through the placed landmarks. The outlines are drawn through the points, not detected on the image. Under the landmark list, **Periksa titik** flags points that look misplaced: landmarks in the wrong order (for example Me above Go, or B ahead of Pog), incisor or S–N lengths outside the usual range, a tilted SN, or a value more than 4 SD from the norm. Click a warning to jump to the point.

Hover or tab to a measure name in the **Pengukuran** list (Sefalometri and Foto wajah) to draw that measure's lines and planes on the image, with everything else dimmed; click the name to keep it shown. **Tampilan gambar** in the image toolbar adjusts brightness, contrast, gamma, sharpening and local contrast, or inverts the image (key I), with presets for bone and teeth, soft tissue, and faint edges. The adjustment is for viewing only, is saved per image in this browser, and never changes the file.

On a tablet, a finger places a point when lifted, with the magnifier above the finger while aiming. Two fingers zoom and pan without placing a point. A stylus places points directly.

3a. **Foto wajah**: trace the extraoral profile photo (nasolabial angle, facial convexity, mentolabial angle, facial height ratios, lips to E-line and Sn–Pg') and the frontal photo (facial thirds, fifths, alar width, chin and dental midline deviation, commissure cant). Angles and ratios need no scale; millimetre values need a ruler in the photo, or on the frontal photo an estimate from the average intercanthal width. Findings go into the soft tissue part of the diagnosis; the profile photo stands in for the cephalogram's lip measures when the cephalogram lacks them.

4. **Gigi & ruang**: tooth sizes are traced on a photo of the study cast (Model studi oklusal rahang atas / bawah; cast photos in occlusion from the front and side can be added as Model studi oklusi dari depan / dari kanan / dari kiri) or, without casts, on the intraoral occlusal photos. A cast photo is preferred automatically: it has no mirror, cheek or angle distortion. Switching the traced photo clears the points traced on the old one. Pick the upper and lower photo, click the mesial and distal contact points for 16 to 26 and 46 to 36 (or use Deteksi AI), trace the arch perimeter, and add the curve of Spee depths. Scale the photo with a ruler in the picture, or one tooth measured with a caliper, or, as a last resort, an estimate from average tooth sizes (Bolton is withheld then). The tab warns when a photo is too oblique for reliable single tooth widths. A caliper override column is available but hidden by default. Howes analysis takes the premolar basal width measured on the cast with a caliper; Carey's guideline for the lower arch is shown with the space analysis. For a patient in the mixed dentition, **Gigi bercampur** predicts the unerupted canine and premolar widths from the lower incisors (Moyers 75% or Tanaka-Johnston). Both tables come from North American samples; use a local table where one exists. **Bentuk lengkung** fits Bonwill-Hawley (anterior radius from the patient's own 1+2+3 widths), a catenary, the beta function (Braun 1998) and generic tapered, ovoid and square forms to the traced contact points, names the closest, and draws it on the photo in green. The generic forms are not a manufacturer's template.
5. **Pemeriksaan klinis** and **Panoramik**: molar and canine class, overjet, overbite, midlines, function, tooth status chart.
6. **Diagnosis & rencana**: skeletal class (ANB and Wits), vertical pattern, Angle class, space per arch, Bolton with a suggested IPR plan per contact, extraction decision with the teeth to extract and anchorage advice. Switch to **Ringkasan untuk pasien** for a plain-language printout in Bahasa Indonesia or English. Print or save as PDF; the report includes the traced cephalogram. **Unduh CSV pengukuran** saves every number of the visit for Excel (choose the Indonesian format with ";" and decimal comma, or the international one), and **Unduh gambar tracing** saves the traced cephalogram as PNG. **Montase foto** lays out the standard record sheet (extraoral, occlusal and intraoral photos in a 3×3 grid, then panoramic and traced cephalogram) for printing or saving as PDF. Under **Data belum lengkap**, each item is a link to the tab and point or field that fills it.
7. **Simulasi**: move the upper and lower incisors (tipping or bodily), pick an extraction pattern, and see the predicted incisor angles, lip position to the E-line, overjet and the space left over in each arch. Lip response ratios are editable.
8. **Perkembangan**: add a visit per appointment. The tab logs wires and elastics, charts key measures over time, superimposes tracings on SN and compares photos side by side or with a before–after slider (**Geser sebelum–sesudah**). The comparison table lists every measure per visit with the change from the first to the last, and downloads as CSV.

## Analyses included

Steiner, Downs, Tweed (FMA, IMPA, FMIA), McNamara, Wits, Jarabak and Björk, dental and soft tissue (E-line, nasolabial angle, soft tissue convexity). Space: arch length discrepancy, curve of Spee, incisor position (Tweed head plate for the lower arch, U1 to NA for the upper), Bolton overall and anterior, Pont's index.

Default norms are published values, mostly from Caucasian samples. Under **Pengaturan & cadangan**, the norm set can be switched to **Deutero-Melayu (sebagian)**. Only SNA, SNB, ANB and the interincisal angle change in this set; every value shows its source. Check those values against the original papers, and type your department's full table into the Rerata and SD override columns. Overrides apply on top of the set.

The **Eastman (materi kuliah Indonesia, umeds)** set uses the Eastman standard taught in Indonesian dental schools: SNA 81±3, SNB 78±3, ANB 3±2, MMPA 27±5, FMPA 27±5, U1 to maxillary plane 109±6, L1 to mandibular plane 93±6, interincisal 135±10 and nasolabial 100±8. With this set, skeletal class comes from the Eastman-corrected ANB (0.5° per degree SNA differs from 81°, used only when SN to maxillary plane is 5–11°). Class I is ANB 2–4°; the other sets use 0–4°.

The Cephalometric tab has a CVM stage guide (Baccetti 2005) next to the stage selector.

## AI (optional)

Add an Anthropic API key in **Pengaturan & cadangan**. The key is stored in this browser only. AI can:

- place cephalometric landmarks as a draft (shown purple until you review them),
- find tooth contact points on occlusal photos,
- read a panoramic radiograph and pre-fill the tooth chart,
- read photos and pre-fill empty clinical fields,
- write a case review from the computed values (sent without the patient's name). The review is a snapshot: the rule-based diagnosis follows every tracing change, but the AI text does not. When the data has changed since the review was written, the report says so and **Perbarui telaah AI** at the top of Diagnosis & rencana writes a new one.

AI landmarking on a compressed photo of a radiograph is less accurate than manual tracing on the original image. Check every point.

## Limits

- Photo-based tooth widths carry perspective error. Use calipers or a scan for final numbers.
- Extraction rules follow common textbook guidance (crowding severity, incisor position, lip profile, skeletal pattern). They do not replace a full treatment plan, growth prediction or a surgical consultation.
