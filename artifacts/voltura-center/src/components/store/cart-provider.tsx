"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { mergeGuestCart, setCartQuantity, type CartLine } from "@/app/actions/cart";
import { toast } from "@/components/ui/toaster";
import { guestCart } from "./guest-cart-store";

type CartContextValue = {
  lines: CartLine[];
  count: number;
  ready: boolean;
  add: (productId: number, quantity?: number, options?: { silent?: boolean; variantId?: number | null }) => void;
  addMany: (items: { productId: number; quantity: number; variantId?: number | null }[], options?: { silent?: boolean }) => void;
  selectVariant: (productId: number, variantId: number) => void;
  setQuantity: (productId: number, quantity: number, variantId?: number | null) => void;
  remove: (productId: number, variantId?: number | null) => void;
  clear: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

const noopSubscribe = () => () => {};

function upsert(lines: CartLine[], productId: number, variantId: number | null, quantity: number): CartLine[] {
  const q = Math.max(0, Math.min(99, Math.floor(quantity)));
  const matches = (l: CartLine) => l.productId === productId && (l.variantId ?? null) === variantId;
  if (!q) return lines.filter((l) => !matches(l));
  return lines.some(matches)
    ? lines.map((l) => (matches(l) ? { ...l, variantId, quantity: q } : l))
    : [...lines, { productId, variantId, quantity: q }];
}

/**
 * Guests: cart in localStorage. Signed-in customers: cart in Supabase.
 * The root layout remounts this provider (via `key`) when the visitor signs in or out.
 */
export function CartProvider({ children, isSignedIn, initialItems }: { children: ReactNode; isSignedIn: boolean; initialItems: CartLine[] }) {
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const guestLines = useSyncExternalStore(guestCart.subscribe, guestCart.get, guestCart.getServer);
  const [serverLines, setServerLines] = useState<CartLine[]>(initialItems);
  const merging = useRef(false);

  // After sign-in, move anything from the guest cart into the saved cart.
  useEffect(() => {
    if (!isSignedIn || merging.current) return;
    const guest = guestCart.get();
    if (!guest.length) return;
    merging.current = true;
    mergeGuestCart(guest).then((merged) => {
      guestCart.set([]);
      setServerLines(merged);
    });
  }, [isSignedIn]);

  const lines = isSignedIn ? serverLines : guestLines;
  const linesRef = useRef(lines);
  useEffect(() => {
    linesRef.current = lines;
  }, [lines]);

  const setQuantity = useCallback(
    (productId: number, quantity: number, variantId: number | null = null) => {
      const next = upsert(linesRef.current, productId, variantId, quantity);
      linesRef.current = next;
      if (isSignedIn) {
        setServerLines(next);
        void setCartQuantity(productId, Math.max(0, Math.min(99, Math.floor(quantity))), variantId);
      } else {
        guestCart.set(next);
      }
    },
    [isSignedIn],
  );

  const add = useCallback<CartContextValue["add"]>(
    (productId, quantity = 1, options) => {
      const variantId = options?.variantId ?? null;
      const existing = linesRef.current.find((l) => l.productId === productId && (l.variantId ?? null) === variantId)?.quantity ?? 0;
      setQuantity(productId, existing + quantity, variantId);
      if (!options?.silent) toast("تمت الإضافة إلى السلة");
    },
    [setQuantity],
  );

  const addMany = useCallback<CartContextValue["addMany"]>(
    (items, options) => {
      let next = linesRef.current;
      const validItems = items.filter((item) =>
        Number.isInteger(item.productId) && item.productId > 0 &&
        Number.isInteger(item.quantity) && item.quantity > 0,
      );

      for (const item of validItems) {
        const variantId = item.variantId ?? null;
        const existing = next.find((line) =>
          line.productId === item.productId && (line.variantId ?? null) === variantId,
        )?.quantity ?? 0;
        next = upsert(next, item.productId, variantId, existing + item.quantity);
      }

      if (!validItems.length) return;
      linesRef.current = next;
      if (isSignedIn) {
        setServerLines(next);
        void Promise.all(validItems.map((item) => {
          const variantId = item.variantId ?? null;
          const quantity = next.find((line) =>
            line.productId === item.productId && (line.variantId ?? null) === variantId,
          )?.quantity ?? 0;
          return setCartQuantity(item.productId, quantity, variantId);
        }));
      } else {
        guestCart.set(next);
      }
      if (!options?.silent) toast("تمت إضافة المنتجات إلى السلة");
    },
    [isSignedIn],
  );

  const selectVariant = useCallback((productId: number, variantId: number) => {
    const current = linesRef.current;
    const pending = current.find((line) => line.productId === productId && line.variantId === null);
    if (!pending) return;

    const existing = current.find((line) => line.productId === productId && line.variantId === variantId);
    const quantity = Math.min(99, pending.quantity + (existing?.quantity ?? 0));
    const next = current
      .filter((line) =>
        !(line.productId === productId && (line.variantId === null || line.variantId === variantId)),
      )
      .concat({ productId, variantId, quantity });

    linesRef.current = next;
    if (isSignedIn) {
      setServerLines(next);
      void Promise.all([
        setCartQuantity(productId, 0, null),
        setCartQuantity(productId, quantity, variantId),
      ]);
    } else {
      guestCart.set(next);
    }
  }, [isSignedIn]);

  const remove = useCallback((productId: number, variantId: number | null = null) => setQuantity(productId, 0, variantId), [setQuantity]);

  // Called after an order is placed (the database already emptied the saved cart).
  const clear = useCallback(() => {
    linesRef.current = [];
    if (isSignedIn) setServerLines([]);
    else guestCart.set([]);
  }, [isSignedIn]);

  const value = useMemo(
    () => ({ lines, count: lines.reduce((s, l) => s + l.quantity, 0), ready: isSignedIn || hydrated, add, addMany, selectVariant, setQuantity, remove, clear }),
    [lines, isSignedIn, hydrated, add, addMany, selectVariant, setQuantity, remove, clear],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
