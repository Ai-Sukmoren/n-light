"use server";

import { claimParkedCart, db, listParkedCarts, parkCart, parkIdValid, validateParkLines } from "@nlight/db";
import { priceLookup } from "@/lib/products";
import { requireStaff } from "@/lib/session";

export async function parkRegisterCart(id: string, raw: unknown) {
  const user = await requireStaff();
  if (!parkIdValid(id)) return "invalid" as const;
  if (db().prepare("SELECT 1 FROM parked_carts WHERE id = ? AND owner_id = ?").get(id, user.id)) return "parked" as const;
  const lines = validateParkLines(raw, await priceLookup());
  if (!lines) return "invalid" as const;
  return parkCart(db(), { owner: user.id, id, lines });
}

export async function listRegisterCarts() {
  const user = await requireStaff();
  return listParkedCarts(db(), user.id);
}

export async function resumeRegisterCart(id: string, claimant: string) {
  const user = await requireStaff();
  return claimParkedCart(db(), { owner: user.id, id, claimant, canSell: await priceLookup() });
}
