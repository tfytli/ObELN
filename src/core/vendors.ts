import { VendorLocation } from "../types";

export const DEFAULT_VENDOR_LOCATIONS: Record<string, VendorLocation> = {
  ABclonal: { city: "MA", country: "USA" },
  "Cell Signaling Technology": { city: "Danvers, MA", country: "USA" },
  CST: { city: "Danvers, MA", country: "USA" },
  Abcam: { city: "Cambridge", country: "UK" },
  "Thermo Fisher Scientific": { city: "Waltham, MA", country: "USA" },
  Invitrogen: { city: "Carlsbad, CA", country: "USA" },
  Gibco: { city: "Grand Island, NY", country: "USA" },
  "Sigma-Aldrich": { city: "St. Louis, MO", country: "USA" },
  Merck: { city: "Darmstadt", country: "Germany" },
  BioLegend: { city: "San Diego, CA", country: "USA" },
  "BD Biosciences": { city: "San Jose, CA", country: "USA" },
  Proteintech: { city: "Rosemont, IL", country: "USA" },
  "Santa Cruz Biotechnology": { city: "Dallas, TX", country: "USA" },
  "R&D Systems": { city: "Minneapolis, MN", country: "USA" },
  eBioscience: { city: "San Diego, CA", country: "USA" },
  "Bio-Rad": { city: "Hercules, CA", country: "USA" },
  Eppendorf: { city: "Hamburg", country: "Germany" },
  Qiagen: { city: "Hilden", country: "Germany" },
  Takara: { city: "Kusatsu", country: "Japan" },
  NEB: { city: "Ipswich, MA", country: "USA" },
  "New England Biolabs": { city: "Ipswich, MA", country: "USA" },
  Promega: { city: "Madison, WI", country: "USA" },
  Corning: { city: "Corning, NY", country: "USA" },
  MedChemExpress: { city: "Monmouth Junction, NJ", country: "USA" },
  MCE: { city: "Monmouth Junction, NJ", country: "USA" },
  Selleck: { city: "Houston, TX", country: "USA" },
  "Precision NanoSystems": { city: "Vancouver, BC", country: "Canada" },
  Cytiva: { city: "Marlborough, MA", country: "USA" },
  Leica: { city: "Wetzlar", country: "Germany" },
  Olympus: { city: "Tokyo", country: "Japan" },
  Nikon: { city: "Tokyo", country: "Japan" },
  Zeiss: { city: "Oberkochen", country: "Germany" },
  Agilent: { city: "Santa Clara, CA", country: "USA" },
  Waters: { city: "Milford, MA", country: "USA" },
  Beckman: { city: "Brea, CA", country: "USA" },
  "Beckman Coulter": { city: "Brea, CA", country: "USA" },
  Beyotime: { city: "Shanghai", country: "China" },
  "碧云天": { city: "Shanghai", country: "China" },
  Vazyme: { city: "Nanjing", country: "China" },
  "诺唯赞": { city: "Nanjing", country: "China" },
  Yeasen: { city: "Shanghai", country: "China" },
  "翌圣": { city: "Shanghai", country: "China" },
  Servicebio: { city: "Wuhan", country: "China" },
  "赛维尔": { city: "Wuhan", country: "China" },
  Solarbio: { city: "Beijing", country: "China" },
  "索莱宝": { city: "Beijing", country: "China" },
  TransGen: { city: "Beijing", country: "China" },
  "全式金": { city: "Beijing", country: "China" },
  Sangon: { city: "Shanghai", country: "China" },
  "生工": { city: "Shanghai", country: "China" },
  AVT: { city: "Shanghai", country: "China" },
  "艾伟拓": { city: "Shanghai", country: "China" },
  Elabscience: { city: "Wuhan", country: "China" },
  SinoBiological: { city: "Beijing", country: "China" },
  "义翘神州": { city: "Beijing", country: "China" },
};

export function lookupVendorLocation(
  vendor: string,
  customMemory: Record<string, VendorLocation>
): VendorLocation | null {
  const trimmed = vendor.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  for (const [key, val] of Object.entries(customMemory)) {
    if (key.toLowerCase() === lower) {
      return val;
    }
  }
  for (const [key, val] of Object.entries(DEFAULT_VENDOR_LOCATIONS)) {
    if (key.toLowerCase() === lower) {
      return val;
    }
  }
  return null;
}

export function normalizeRrid(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (/^RRID:/i.test(trimmed)) {
    return "RRID:" + trimmed.replace(/^RRID:\s*/i, "");
  }
  if (/^(AB|SCR|CVCL|Addgene|IMSR|WB|ZFIN|BDSC|FlyBase)_/i.test(trimmed)) {
    return `RRID:${trimmed}`;
  }
  return trimmed;
}

export function getSciCrunchUrl(rrid: string): string {
  const norm = normalizeRrid(rrid);
  if (!norm) return "";
  const idPart = norm.replace(/^RRID:/i, "");
  return `https://scicrunch.org/resolver/RRID:${encodeURIComponent(idPart)}`;
}
