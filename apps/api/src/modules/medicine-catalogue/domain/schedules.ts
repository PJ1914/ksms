/**
 * Schedule SUGGESTIONS for the medicine catalogue (docs/architecture/MEDICINE_CATALOGUE.md section 5).
 *
 * Source: the consolidated Drugs Rules, 1945 published by CDSCO (cdsco.gov.in, 2022 consolidation) — Schedule H
 * (entries 1-551), Schedule H1 (entries 1-48) and Schedule X — plus later notifications listed below.
 * Spelling mistakes in the official text are corrected here (for example "Aliopurinol" -> Allopurinol,
 * "Primonidine" -> Brimonidine, "Tniacetazone" -> Thiacetazone). Omitted entries ("****") are left out.
 *
 * Later changes included:
 *  - Pregabalin -> Schedule H1: G.S.R. 377(E), 13 May 2026 (Gazette 20 May 2026).
 *  - Acitretin -> Schedule H (2022 notification).
 *
 * THIS IS A SUGGESTION FOR THE PHARMACIST, NOT A LEGAL DETERMINATION. The shop always confirms the schedule
 * printed on the pack. Before this list is relied on in production a registered pharmacist reviews it
 * (MEDICINE_CATALOGUE.md section 9) and the list is checked against the latest CDSCO gazette notifications.
 */

export type ScheduleLevel = 'X' | 'H1' | 'H';
/** LISTED: the substance is named in the schedule. CLASS: it falls in a class the schedule names
 * (e.g. Schedule H entry 32 "Antibiotics", entry 127 "Corticosteroids"). */
export type ScheduleBasis = 'LISTED' | 'CLASS';

export interface ScheduleMatch {
  schedule: ScheduleLevel;
  basis: ScheduleBasis;
  /** What matched, e.g. "Schedule H1: Levofloxacin" or "Schedule H (class: Antibiotics)". */
  source: string;
}

/** Schedule X (Drugs Rules, 1945). Any stereoisomer, salt or preparation of these is covered (note 1),
 * so Esketamine (an isomer of Ketamine) is included. */
// prettier-ignore
const SCHEDULE_X = [
  'Amobarbital', 'Amphetamine', 'Barbital', 'Cyclobarbital', 'Dexamphetamine', 'Ethchlorvynol',
  'Glutethimide', 'Ketamine', 'Esketamine', 'Meprobamate', 'Methamphetamine', 'Methylphenidate',
  'Methylphenobarbital', 'Pentobarbital', 'Phencyclidine', 'Phenmetrazine', 'Secobarbital',
];

/** Schedule H1 entries 1-48 (G.S.R. 588(E), 2013, and later additions) plus Pregabalin (2026). */
// prettier-ignore
const SCHEDULE_H1 = [
  'Alprazolam', 'Balofloxacin', 'Buprenorphine', 'Capreomycin', 'Cefdinir', 'Cefditoren', 'Cefepime',
  'Cefetamet', 'Cefixime', 'Cefoperazone', 'Cefotaxime', 'Cefpirome', 'Cefpodoxime', 'Ceftazidime',
  'Ceftibuten', 'Ceftizoxime', 'Ceftriaxone', 'Chlordiazepoxide', 'Clofazimine', 'Codeine',
  'Cycloserine', 'Diazepam', 'Diphenoxylate', 'Doripenem', 'Ertapenem', 'Ethambutol', 'Ethionamide',
  'Faropenem', 'Gemifloxacin', 'Imipenem', 'Isoniazid', 'Levofloxacin', 'Meropenem', 'Midazolam',
  'Moxifloxacin', 'Nitrazepam', 'Pentazocine', 'Prulifloxacin', 'Pyrazinamide', 'Rifabutin',
  'Rifampicin', 'Sodium Para-aminosalicylate', 'Sparfloxacin', 'Thiacetazone', 'Tramadol', 'Zolpidem',
  'Oxytocin', 'Tapentadol', 'Pregabalin',
];

/** Schedule H substances named in the schedule (entries 1-551), spelling corrected, plus Acitretin (2022). */
// prettier-ignore
const SCHEDULE_H = [
  'Abacavir', 'Abciximab', 'Acamprosate', 'Acebutolol', 'Aclarubicin', 'Albendazole', 'Alclometasone',
  'Alteplase', 'Acyclovir', 'Adenosine', 'Adrenocorticotrophic Hormone', 'Corticotropin', 'Alendronate',
  'Allopurinol', 'Alphachymotrypsin', 'Alpha Chymotrypsin', 'Alprostadil', 'Amantadine', 'Amifostine',
  'Amikacin', 'Amiloride', 'Amineptine', 'Aminoglutethimide', 'Aminosalicylic Acid', 'Amiodarone',
  'Amitriptyline', 'Amlodipine', 'Amoscanate', 'Amoxapine', 'Amrinone', 'Analgin', 'Apraclonidine',
  'Aprotinin', 'Arteether', 'Artemether', 'Artesunate', 'Articaine', 'Atenolol', 'Atracurium',
  'Atorvastatin', 'Auranofin', 'Azathioprine', 'Aztreonam', 'Bacampicillin', 'Baclofen', 'Balsalazide',
  'Bambuterol', 'Barbituric Acid', 'Basiliximab', 'Benazepril', 'Benidipine', 'Benserazide',
  'Betahistine', 'Bethanidine', 'Bezafibrate', 'Bicalutamide', 'Biclotymol', 'Bifonazole',
  'Bimatoprost', 'Biperiden', 'Biphenyl Acetic Acid', 'Felbinac', 'Bitoscanate', 'Bleomycin',
  'Brimonidine', 'Bromhexine', 'Bromocriptine', 'Budesonide', 'Bulaquine', 'Bupivacaine', 'Bupropion',
  'Buspirone', 'Butenafine', 'Butorphanol', 'Cabergoline', 'Calcium Dobesilate', 'Candesartan',
  'Capecitabine', 'Captopril', 'Carbidopa', 'Carbocisteine', 'Carboplatin', 'Carboquone',
  'Carisoprodol', 'L-Carnitine', 'Levocarnitine', 'Carteolol', 'Carvedilol', 'Cefadroxil', 'Cefazolin',
  'Cefuroxime', 'Celecoxib', 'Centchroman', 'Ormeloxifene', 'Centbutindole', 'Centpropazine',
  'Cetirizine', 'Chlormezanone', 'Chlorpromazine', 'Chlorzoxazone', 'Cimetidine', 'Cinnarizine',
  'Ciprofloxacin', 'Cisplatin', 'Citalopram', 'Clarithromycin', 'Clavulanic Acid',
  'Clidinium', 'Clindamycin', 'Clobazam', 'Clobetasol', 'Clobetasone', 'Clofibrate', 'Clonazepam',
  'Clonidine', 'Clopamide', 'Clopidogrel', 'Clostebol', 'Clotrimazole', 'Clozapine', 'Colchicine',
  'Cotrimoxazole', 'Cyclandelate', 'Cyclosporine', 'Daclizumab', 'Danazol', 'Dapsone', 'Desloratadine',
  'Desmopressin', 'Desogestrel', 'Dexrazoxane', 'Dextranomer', 'Dextropropoxyphene', 'Diazoxide',
  'Diclofenac', 'Dicyclomine', 'Didanosine', 'Digoxin', 'Dilazep', 'Diltiazem', 'Dinoprostone',
  'Dipivefrin', 'Pamidronate', 'Disopyramide', 'Docetaxel', 'Domperidone', 'Donepezil', 'Dopamine',
  'Dothiepin', 'Doxapram', 'Doxazosin', 'Doxepin', 'Doxorubicin', 'Drotrecogin Alfa', 'Ebastine',
  'Econazole', 'Efavirenz', 'Enalapril', 'Enfenamic Acid', 'Epinephrine', 'Epirubicin',
  'Eptifibatide', 'Esomeprazole', 'Estradiol', 'Estramustine', 'Etanercept', 'Ethacridine',
  'Ethamsylate', 'Ethinylestradiol', 'Etidronate', 'Etodolac', 'Etomidate', 'Etoposide', 'Exemestane',
  'Famciclovir', 'Famotidine', 'Fenbendazole', 'Fenofibrate', 'Fexofenadine', 'Finasteride',
  'Flavoxate', 'Fluorouracil', 'Fludarabine', 'Flufenamic Acid', 'Flunarizine', 'Fluoxetine',
  'Flupentixol', 'Fluphenazine', 'Flurazepam', 'Flurbiprofen', 'Flutamide', 'Fluticasone',
  'Fluvoxamine', 'Formestane', 'Fosfestrol', 'Fosinopril', 'Fosphenytoin', 'Fotemustine', 'Gabapentin',
  'Galantamine', 'Gallamine', 'Ganciclovir', 'Ganirelix', 'Gatifloxacin', 'Gemcitabine', 'Gemfibrozil',
  'Gemtuzumab', 'Chenodeoxycholic Acid', 'Gliclazide', 'Glimepiride', 'Glipizide', 'Glucagon',
  'Glycopyrrolate', 'Goserelin', 'Granisetron', 'Guanethidine', 'Guggulipid', 'Gugulipid',
  'Haloperidol', 'Heparin', 'Hepatitis B Vaccine', 'Hyaluronidase', 'Hydrocortisone', 'Hydrotalcite',
  'Hydroxyzine', 'Ibuprofen', 'Idebenone', 'Indapamide', 'Imipramine', 'Indinavir', 'Indomethacin',
  'Insulin Human', 'Interferon', 'Iobitridol', 'Iohexol', 'Iopamidol', 'Iomeprol', 'Iopromide',
  'Irbesartan', 'Irinotecan', 'Isepamicin', 'Isocarboxazid', 'Isoflurane', 'Isosorbide',
  'Isotretinoin', 'Isoxsuprine', 'Itopride', 'Ketoconazole', 'Ketoprofen', 'Ketorolac', 'Labetalol',
  'Lacidipine', 'Lamivudine', 'Lamotrigine', 'Latanoprost', 'Leflunomide', 'Lercanidipine',
  'Letrozole', 'Leuprolide', 'Levamisole', 'Levarterenol', 'Levobunolol', 'Levocetirizine',
  'Levodopa', 'Lidoflazine', 'Linezolid', 'Lithium', 'Lofepramine', 'Loperamide', 'Lorazepam',
  'Losartan', 'Loteprednol', 'Lovastatin', 'Loxapine', 'Mebendazole', 'Mebeverine',
  'Medroxyprogesterone', 'Mefenamic Acid', 'Mefloquine', 'Megestrol', 'Meglumine Iocarmate',
  'Melitracen', 'Meloxicam', 'Mephenesin', 'Mephentermine', 'Mesterolone', 'Metaxalone',
  'Methicillin', 'Methocarbamol', 'Methotrexate', 'Metoclopramide', 'Metoprolol', 'Metrizamide',
  'Metronidazole', 'Mexiletine', 'Mianserin', 'Miconazole', 'Mifepristone', 'Milrinone', 'Miltefosine',
  'Minocycline', 'Minoxidil', 'Mirtazapine', 'Misoprostol', 'Mitoxantrone', 'Mizolastine',
  'Moclobemide', 'Mometasone', 'Montelukast', 'Morphazinamide', 'Mosapride', 'Mycophenolate',
  'Nadifloxacin', 'Nadolol', 'Nafarelin', 'Nalidixic Acid', 'Naproxen', 'Natamycin', 'Nateglinide',
  'N-Butyl-2-Cyanoacrylate', 'Nebivolol', 'Nabumetone', 'Nelfinavir', 'Netilmicin', 'Nevirapine',
  'Nicergoline', 'Nicorandil', 'Nifedipine', 'Nimesulide', 'Nimustine', 'Nitroglycerin',
  'Norethisterone', 'Norfloxacin', 'Octylonium', 'Ofloxacin', 'Olanzapine', 'Omeprazole', 'Ornidazole',
  'Orphenadrine', 'Oxazepam', 'Oxazolidine', 'Oxcarbazepine', 'Oxethazaine', 'Oxiconazole',
  'Oxolinic Acid', 'Oxprenolol', 'Oxybutynin', 'Oxyfedrine', 'Oxymetazoline', 'Oxyphenbutazone',
  'Ozothine', 'Paclitaxel', 'Pancuronium', 'Pantoprazole', 'Para-Aminosalicylic Acid', 'Parecoxib',
  'Paroxetine', 'Penicillamine', 'Pentoxifylline', 'Peplomycin', 'Phenelzine', 'Phenobarbital',
  'Phenylbutazone', 'Pimozide', 'Pindolol', 'Pioglitazone', 'Piracetam', 'Piroxicam', 'Polidocanol',
  'Polyestradiol', 'Poractant Alfa', 'Praziquantel', 'Prednimustine', 'Prednisolone', 'Prenoxdiazine',
  'Promazine', 'Promegestone', 'Propafenone', 'Propranolol', 'Propofol', 'Protriptyline', 'Pyrvinium',
  'Quetiapine', 'Quinapril', 'Quinidine', 'Rabeprazole', 'Racecadotril', 'Raloxifene', 'Ramipril',
  'Ranitidine', 'Reboxetine', 'Repaglinide', 'Reproterol', 'Rilmenidine', 'Riluzole', 'Risperidone',
  'Ritonavir', 'Ritodrine', 'Rituximab', 'Rivastigmine', 'Rocuronium', 'Ropinirole', 'Rosoxacin',
  'Rosiglitazone', 'Salbutamol', 'Sulfasalazine', 'Calcitonin', 'Saquinavir', 'Satranidazole',
  'Secnidazole', 'Serratiopeptidase', 'Sertraline', 'Sibutramine', 'Sildenafil', 'Simvastatin',
  'Sirolimus', 'Sisomicin', 'S-Neominophagen', 'Sodium Picosulphate', 'Sodium Cromoglycate',
  'Sodium Hyaluronate', 'Hyaluronic Acid', 'Sodium Valproate', 'Iothalamate', 'Somatostatin',
  'Somatropin', 'Sotalol', 'Spectinomycin', 'Spironolactone', 'Stavudine', 'Sucralfate', 'Sulfadoxine',
  'Sulphamethoxine', 'Sulfamethoxypyridazine', 'Sulfaphenazole', 'Sulpiride', 'Sulprostone',
  'Sumatriptan', 'Tacrine', 'Tamsulosin', 'Trapidil', 'Tegaserod', 'Teicoplanin', 'Telmisartan',
  'Temozolomide', 'Terazosin', 'Terbutaline', 'Terfenadine', 'Terizidone', 'Terlipressin',
  'Testosterone', 'Tertatolol', 'Thalidomide', 'Thiocolchicoside', 'Thiopropazate', 'Thymogene',
  'Thymosin Alpha 1', 'Tiaprofenic Acid', 'Tibolone', 'Timolol', 'Tinidazole', 'Tizanidine',
  'Tobramycin', 'Tolfenamic Acid', 'Topiramate', 'Topotecan', 'Tranexamic Acid', 'Tranylcypromine',
  'Trazodone', 'Tretinoin', 'Trifluoperazine', 'Trifluperidol', 'Triflusal', 'Trimetazidine',
  'Trimipramine', 'Tripotassium Dicitrato Bismuthate', 'Bismuth Subcitrate', 'Tromantadine',
  'Urokinase', 'Valsartan', 'Vasopressin', 'Vecuronium', 'Venlafaxine', 'Verapamil', 'Verteporfin',
  'Vincristine', 'Vinblastine', 'Vindesine', 'Vinorelbine', 'Xipamide', 'Zidovudine', 'Ziprasidone',
  'Zoledronic Acid', 'Zopiclone', 'Zuclopenthixol', 'Etizolam', 'Beclomethasone', 'Betamethasone',
  'Desonide', 'Desoximetasone', 'Dexamethasone', 'Diflorasone', 'Fluocinonide', 'Fluocinolone',
  'Halobetasol', 'Halometasone', 'Methylprednisolone', 'Prednicarbate', 'Triamcinolone', 'Acitretin',
  'Hydroquinone',
];

/**
 * Classes Schedule H names without listing members: entry 32 Antibiotics, 31 Androgenic/Oestrogenic/
 * Progestational substances, 127 Corticosteroids, the Ergot alkaloids, Phenothiazines, Sulphonamides,
 * Rauwolfia alkaloids, Halogenated hydroxyquinolines, plus insulin and parenteral iron. Members below are the
 * common ones sold in India; matching one gives a CLASS suggestion.
 */
// prettier-ignore
const SCHEDULE_H_CLASSES: Record<string, string[]> = {
  Antibiotics: [
    'Amoxicillin', 'Ampicillin', 'Cloxacillin', 'Dicloxacillin', 'Flucloxacillin', 'Penicillin',
    'Benzathine Penicillin', 'Phenoxymethylpenicillin', 'Piperacillin', 'Tazobactam', 'Sulbactam',
    'Azithromycin', 'Erythromycin', 'Roxithromycin', 'Doxycycline', 'Tetracycline', 'Oxytetracycline',
    'Cefalexin', 'Cefaclor', 'Cefprozil', 'Gentamicin', 'Neomycin', 'Framycetin', 'Streptomycin',
    'Kanamycin', 'Fusidic Acid', 'Mupirocin', 'Vancomycin', 'Chloramphenicol', 'Nitrofurantoin',
    'Fosfomycin', 'Rifaximin', 'Colistin', 'Colistimethate', 'Polymyxin B', 'Bacitracin', 'Lincomycin', 'Trimethoprim',
    'Amphotericin', 'Nystatin', 'Griseofulvin', 'Cefoxitin', 'Ceftaroline', 'Tigecycline',
    'Daptomycin', 'Retapamulin', 'Lomefloxacin', 'Pefloxacin', 'Nemonoxacin',
  ],
  // Note 2 of Schedule H also covers derivatives of named substances.
  'derivative of a listed substance': ['Escitalopram', 'Dexketoprofen'],
  Corticosteroids: [
    'Deflazacort', 'Fludrocortisone', 'Fluorometholone', 'Prednisone', 'Difluprednate', 'Rimexolone',
    'Ciclesonide', 'Flunisolide', 'Clocortolone', 'Fluticasone Furoate',
  ],
  'Androgenic, oestrogenic and progestational substances': [
    'Progesterone', 'Dydrogesterone', 'Levonorgestrel', 'Norgestrel', 'Estriol', 'Conjugated Estrogens',
    'Nandrolone', 'Cyproterone', 'Drospirenone', 'Allylestrenol', 'Hydroxyprogesterone', 'Dienogest',
    'Gestodene', 'Lynestrenol', 'Ethylestrenol', 'Oxandrolone', 'Clomiphene',
  ],
  'Ergot alkaloids': [
    'Ergotamine', 'Dihydroergotamine', 'Methylergometrine', 'Methylergonovine', 'Ergometrine',
    'Dihydroergocristine', 'Co-Dergocrine', 'Ergoloid',
  ],
  Phenothiazines: [
    'Promethazine', 'Prochlorperazine', 'Thioridazine', 'Perphenazine', 'Triflupromazine',
    'Chlorprothixene',
  ],
  Sulphonamides: ['Sulfamethoxazole', 'Sulfadiazine', 'Sulfacetamide', 'Sulfanilamide'],
  'Rauwolfia alkaloids': ['Reserpine', 'Rauwolfia'],
  'Halogenated hydroxyquinolines': ['Clioquinol', 'Iodoquinol', 'Chlorquinaldol', 'Diiodohydroxyquinoline'],
  Insulin: ['Insulin'],
};

/** Word-level spelling variants -> one spelling, so "Amoxycillin" matches "Amoxicillin". */
const SPELLINGS: Record<string, string> = {
  amoxycillin: 'amoxicillin',
  cephalexin: 'cefalexin',
  cefadroxyl: 'cefadroxil',
  aciclovir: 'acyclovir',
  valaciclovir: 'valacyclovir',
  ciclosporin: 'cyclosporine',
  cyclosporin: 'cyclosporine',
  cyclosporins: 'cyclosporine',
  rifampin: 'rifampicin',
  adrenaline: 'epinephrine',
  noradrenaline: 'levarterenol',
  norepinephrine: 'levarterenol',
  dicycloverine: 'dicyclomine',
  dosulepin: 'dothiepin',
  flupenthixol: 'flupentixol',
  etamsylate: 'ethamsylate',
  cromoglicate: 'cromoglycate',
  phenobarbitone: 'phenobarbital',
  albuterol: 'salbutamol',
  glycopyrronium: 'glycopyrrolate',
  leuprorelin: 'leuprolide',
  metamizole: 'analgin',
  otilonium: 'octylonium',
  oxetacaine: 'oxethazaine',
  dexamfetamine: 'dexamphetamine',
  beclometasone: 'beclomethasone',
  galanthamine: 'galantamine',
  divalproex: 'valproate',
  ethinyloestradiol: 'ethinylestradiol',
  ethinylestradiol: 'ethinylestradiol',
  amitryptyline: 'amitriptyline',
  hydroxizine: 'hydroxyzine',
  propanolol: 'propranolol',
  temozolamide: 'temozolomide',
  digoxine: 'digoxin',
  tazobactum: 'tazobactam',
};

/** Phrases rewritten before word handling. */
const PHRASES: [RegExp, string][] = [
  [/\bglyceryl trinitrate\b/g, 'nitroglycerin'],
  [/\bvalproic acid\b/g, 'valproate'],
  [/\balendronic acid\b/g, 'alendronate'],
  [/\bethinyl estradiol\b/g, 'ethinylestradiol'],
  [/\bmedroxy progesterone\b/g, 'medroxyprogesterone'],
  [/\bpara amino salicylic acid\b/g, 'para aminosalicylic acid'],
  [/\bl carnitine\b/g, 'levocarnitine'],
  [/\blevo carnitine\b/g, 'levocarnitine'],
  [/\balpha beta arteether\b/g, 'arteether'],
  [/\bco trimoxazole\b/g, 'cotrimoxazole'],
  [/\bguggul\w*\b/g, 'guggulipid'],
];

/** Salt and form words removed from a substance name before matching ("Amlodipine Besylate" -> amlodipine). */
const SALT_WORDS = new Set(
  (
    'hydrochloride dihydrochloride hcl hydrobromide hbr sodium potassium calcium magnesium disodium ' +
    'dipotassium sulfate bisulfate besylate besilate maleate mesylate mesilate tartrate bitartrate ' +
    'fumarate hemifumarate acetate citrate succinate phosphate lactate propionate dipropionate valerate ' +
    'furoate butyrate monohydrate dihydrate trihydrate pentahydrate sesquihydrate hemihydrate hydrate ' +
    'anhydrous axetil proxetil pivoxil decanoate enanthate bromide chloride carbonate tromethamine ' +
    'trometamol mofetil ip bp usp base nitrate dinitrate mononitrate olamine hyclate stearate estolate ' +
    'ethylsuccinate palmitate embonate pamoate cilexetil medoxomil hemisulfate dimesylate'
  ).split(' '),
);

/** Normalised substance key used on both sides of the match. */
export function substanceKey(name: string): string {
  let s = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/sulph/g, 'sulf')
    .replace(/oestr/g, 'estr')
    .replace(/[-/,.&()]/g, ' ')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [re, to] of PHRASES) s = s.replace(re, to);
  const words = s.split(' ').map((w) => SPELLINGS[w] ?? w);
  const kept = words.filter((w) => w && !SALT_WORDS.has(w) && !/^\d+$/.test(w));
  return (kept.length ? kept : words).join(' ');
}

interface Entry {
  key: string;
  match: ScheduleMatch;
}

const RANK: Record<ScheduleLevel, number> = { X: 3, H1: 2, H: 1 };

function buildEntries(): Entry[] {
  const out: Entry[] = [];
  const add = (names: string[], schedule: ScheduleLevel, basis: ScheduleBasis, label: string) => {
    for (const n of names) {
      out.push({
        key: substanceKey(n),
        match: {
          schedule,
          basis,
          source: basis === 'LISTED' ? `Schedule ${schedule}: ${n}` : label,
        },
      });
    }
  };
  add(SCHEDULE_X, 'X', 'LISTED', '');
  add(SCHEDULE_H1, 'H1', 'LISTED', '');
  add(SCHEDULE_H, 'H', 'LISTED', '');
  for (const [cls, names] of Object.entries(SCHEDULE_H_CLASSES)) {
    add(names, 'H', 'CLASS', `Schedule H (class: ${cls})`);
  }
  // longest keys first, so "insulin human" wins over "insulin"
  return out.sort((a, b) => b.key.length - a.key.length);
}

const ENTRIES = buildEntries();

const better = (a: ScheduleMatch | null, b: ScheduleMatch): ScheduleMatch =>
  !a ||
  RANK[b.schedule] > RANK[a.schedule] ||
  (RANK[b.schedule] === RANK[a.schedule] && a.basis === 'CLASS' && b.basis === 'LISTED')
    ? b
    : a;

/**
 * The schedule suggested for one substance. A dataset name matches an entry when its key equals the entry's
 * key or starts with it followed by a space ("levofloxacin hemihydrate" -> Levofloxacin). The strictest match
 * wins (X > H1 > H), and a named entry beats a class at the same level.
 */
export function scheduleForSubstance(name: string): ScheduleMatch | null {
  const key = substanceKey(name);
  if (!key) return null;
  let best: ScheduleMatch | null = null;
  for (const e of ENTRIES) {
    if (key === e.key || key.startsWith(`${e.key} `)) best = better(best, e.match);
  }
  return best;
}

/** Parenteral iron is Schedule H ("Iron preparation for parenteral use"). */
const PARENTERAL_IRON = /\b(iron|ferric|ferrous)\b/;

/** Strictest suggestion over all salts of a medicine. */
export function scheduleForComposition(substances: string[], form: string): ScheduleMatch | null {
  let best: ScheduleMatch | null = null;
  for (const s of substances) {
    const m = scheduleForSubstance(s);
    if (m) best = better(best, m);
    if (form === 'INJECTION' && PARENTERAL_IRON.test(substanceKey(s))) {
      best = better(best, {
        schedule: 'H',
        basis: 'LISTED',
        source: 'Schedule H: Iron preparation for parenteral use',
      });
    }
  }
  return best;
}

/** Counts for the import report and docs. */
export const SCHEDULE_LIST_SIZES = {
  X: SCHEDULE_X.length,
  H1: SCHEDULE_H1.length,
  H: SCHEDULE_H.length,
  classMembers: Object.values(SCHEDULE_H_CLASSES).reduce((n, l) => n + l.length, 0),
};
