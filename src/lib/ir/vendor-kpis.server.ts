import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { VENDOR_KPI_DIR, vendorKpis, type VendorKpiFile, type VendorKpis } from "./vendor-kpis";

export interface VendorKpiAnswer {
  kpis: VendorKpis | null;
  /** "own": the company has figures read from its own documents, so the vendor's are not shown; "none": no stored vendor file */
  why?: "own" | "none";
}

/**
 * The stored vendor file of one company, read from private storage; no provider call. Given only for a
 * company whose own documents have produced no figures: where they have, ours are the record and the
 * vendor's stay in the private difference list (`scripts/vendor-kpis-diff.ts`).
 */
export async function readVendorKpis(ticker: string): Promise<VendorKpiAnswer> {
  const { data: own, error } = await supabaseAdmin.from("ir_company_series").select("stats").eq("ticker", ticker).maybeSingle();
  if (error) throw new Error(error.message);
  if (Number((own?.stats as { series?: number } | null)?.series ?? 0) > 0) return { kpis: null, why: "own" };
  const file = await supabaseAdmin.storage.from("datasets").download(`${VENDOR_KPI_DIR}/${ticker}.json`);
  if (file.error || !file.data) return { kpis: null, why: "none" };
  let parsed: VendorKpiFile;
  try {
    parsed = JSON.parse(await file.data.text()) as VendorKpiFile;
  } catch {
    return { kpis: null, why: "none" };
  }
  const kpis = vendorKpis(ticker, parsed);
  return kpis ? { kpis } : { kpis: null, why: "none" };
}
