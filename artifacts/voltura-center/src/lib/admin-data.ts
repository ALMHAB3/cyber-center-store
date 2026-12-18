import "server-only";
import { getAdminDataClient } from "./auth";

export async function getAdminOptions(action: "view" | "create" | "edit" = "view") {
  const supabase = await getAdminDataClient("products", action);
  const [{ data: categories }, { data: brands }] = await Promise.all([
    supabase.from("categories").select("id, name, parent_id").order("sort_order"),
    supabase.from("brands").select("id, name").order("sort_order"),
  ]);
  return { categories: categories ?? [], brands: brands ?? [] };
}
