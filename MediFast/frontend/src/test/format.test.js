import { describe, it, expect, vi, afterEach } from "vitest";
import { rupees, timeAgo, STATUS_LABEL, statusTone } from "../utils/format";
import { distanceM, fmtDistance, fmtMinutes, toPoint, directionsUrl } from "../utils/geo";
import { PAYMENT_LABEL, paymentTone } from "../utils/razorpay";

afterEach(() => vi.useRealTimers());

describe("format helpers", () => {
  it("formats rupees without decimals", () => {
    expect(rupees(74)).toBe("₹74");
    expect(rupees("31.6")).toBe("₹32");
  });

  it("describes how long ago something happened", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T12:00:00Z"));
    expect(timeAgo("2026-11-27T11:59:30Z")).toBe("just now");
    expect(timeAgo("2026-11-27T11:45:00Z")).toBe("15 min ago");
    expect(timeAgo("2026-11-27T09:00:00Z")).toBe("3 h ago");
  });

  it("has a label and colour for every order status", () => {
    for (const s of ["PLACED", "ACCEPTED", "PREPARING", "ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]) {
      expect(STATUS_LABEL[s]).toBeTruthy();
    }
    expect(statusTone("DELIVERED")).toBe("good");
    expect(statusTone("CANCELLED")).toBe("bad");
    expect(paymentTone("PAID")).toBe("good");
    expect(PAYMENT_LABEL.REFUND_FAILED).toBe("Refund pending");
  });
});

describe("geo helpers", () => {
  it("measures distance between two points", () => {
    // 0.001° of latitude is about 111 m.
    expect(distanceM({ lat: 30, lng: 76 }, { lat: 30.001, lng: 76 })).toBeCloseTo(111.2, 0);
  });

  it("formats distances and durations for people", () => {
    expect(fmtDistance(3)).toBe("10 m");
    expect(fmtDistance(456)).toBe("460 m");
    expect(fmtDistance(1234)).toBe("1.2 km");
    expect(fmtMinutes(20)).toBe("1 min");
    expect(fmtMinutes(300)).toBe("5 min");
    expect(fmtMinutes(4500)).toBe("1 h 15 min");
  });

  it("builds points and directions links safely", () => {
    expect(toPoint("30.5", "76.1")).toEqual({ lat: 30.5, lng: 76.1 });
    expect(toPoint(null, 76)).toBeNull();
    expect(directionsUrl(30, 76, "driving")).toContain("destination=30,76&travelmode=driving");
  });
});
