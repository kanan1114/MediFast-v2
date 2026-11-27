import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

// The cart asks the API for the pharmacy's delivery fee; answer it without a server.
vi.mock("../api", () => ({
  default: { get: vi.fn(async url => ({ data: { pharmacy: { delivery_fee: url.endsWith("/2") ? 15 : 10 } } })) }
}));
const { CartProvider, useCart } = await import("../context/CartContext");

const med = (id, rx = false) => ({ medicine_id: id, name: `Medicine ${id}`, price: 30, category_name: "Test", requires_prescription: rx });
const campus = { pharmacy_id: 1, name: "Campus Chemist", price: 32 };
const health = { pharmacy_id: 2, name: "Health Pharmacy", price: 28 };

beforeEach(() => localStorage.clear());
const setup = () => renderHook(() => useCart(), { wrapper: CartProvider });

describe("cart", () => {
  it("adds items, counts them and uses the pharmacy's price and delivery fee", async () => {
    const { result } = setup();
    act(() => { result.current.addToCart(med(1), campus); });
    act(() => { result.current.addToCart(med(1), campus); });
    expect(result.current.count).toBe(2);
    expect(result.current.subtotal).toBe(64);
    await waitFor(() => expect(result.current.deliveryFee).toBe(10));
    expect(result.current.total).toBe(74);
  });

  it("holds items from one pharmacy only, and asks before switching", async () => {
    const { result } = setup();
    act(() => { result.current.addToCart(med(1), campus); });
    let outcome;
    act(() => { outcome = result.current.addToCart(med(2), health); });
    expect(outcome).toBe("conflict");
    expect(result.current.items).toHaveLength(1);
    expect(result.current.pending.pharmacy.name).toBe("Health Pharmacy");

    act(() => result.current.confirmSwitch());
    expect(result.current.items.map(i => i.pharmacyName)).toEqual(["Health Pharmacy"]);
    await waitFor(() => expect(result.current.deliveryFee).toBe(15));
  });

  it("caps quantities and removes a line at zero", () => {
    const { result } = setup();
    act(() => { result.current.addToCart(med(1), campus); });
    act(() => result.current.updateQuantity("1", 50));
    expect(result.current.items[0].quantity).toBe(result.current.MAX_QTY);
    act(() => result.current.updateQuantity("1", 0));
    expect(result.current.items).toHaveLength(0);
  });

  it("knows when a prescription is needed, and remembers the cart after a reload", () => {
    const { result, unmount } = setup();
    act(() => { result.current.addToCart(med(11, true), campus); });
    expect(result.current.needsPrescription).toBe(true);
    unmount();
    const again = setup();
    expect(again.result.current.items).toHaveLength(1);
  });
});
