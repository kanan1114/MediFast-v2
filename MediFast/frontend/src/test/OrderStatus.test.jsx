import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import OrderStatus from "../components/OrderStatus";

const at = t => `2026-11-27T${t}:00Z`;

describe("<OrderStatus />", () => {
  it("marks finished steps, highlights the current one and shows when each happened", () => {
    const history = [
      { to_status: "PLACED", created_at: at("10:00") },
      { to_status: "ACCEPTED", created_at: at("10:05") }
    ];
    const { container } = render(<OrderStatus status="ACCEPTED" history={history} />);
    const steps = container.querySelectorAll(".tl-step");
    expect(steps).toHaveLength(6);
    expect(steps[0]).toHaveClass("is-done");
    expect(steps[1]).toHaveClass("is-current");
    expect(steps[2]).not.toHaveClass("is-done");
    expect(container.querySelectorAll(".tl-time")).toHaveLength(2);
    expect(screen.getByText("The pharmacy has your order")).toBeInTheDocument();
  });

  it("shows picked-up orders as on the way", () => {
    const { container } = render(<OrderStatus status="PICKED_UP" history={[{ to_status: "PICKED_UP", created_at: at("11:00") }]} />);
    expect(container.querySelector(".is-current")).toHaveTextContent("On the way");
  });

  it("shows a cancelled order on its own", () => {
    render(<OrderStatus status="CANCELLED" history={[]} />);
    expect(screen.getByText("Order cancelled")).toBeInTheDocument();
    expect(screen.queryByText("Delivered")).not.toBeInTheDocument();
  });
});
