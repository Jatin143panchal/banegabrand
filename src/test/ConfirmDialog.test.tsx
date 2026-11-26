import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useState } from "react";
import { ConfirmDialogProvider, useConfirm } from "@/components/ConfirmDialog";

function Harness() {
  const confirm = useConfirm();
  const [result, setResult] = useState("idle");

  return (
    <div>
      <button
        onClick={async () => {
          const ok = await confirm({
            title: "Delete record?",
            description: "This cannot be undone.",
            confirmLabel: "Delete Now",
            destructive: true,
          });
          setResult(ok ? "confirmed" : "cancelled");
        }}
      >
        Trigger
      </button>
      <span data-testid="result">{result}</span>
    </div>
  );
}

describe("ConfirmDialogProvider", () => {
  it("resolves true on confirm and false on cancel", async () => {
    render(
      <ConfirmDialogProvider>
        <Harness />
      </ConfirmDialogProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Trigger" }));
    expect(await screen.findByText("Delete record?")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    await waitFor(() => expect(screen.getByTestId("result")).toHaveTextContent("cancelled"));

    fireEvent.click(screen.getByRole("button", { name: "Trigger" }));
    expect(await screen.findByText("Delete record?")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete Now" }));
    });
    await waitFor(() => expect(screen.getByTestId("result")).toHaveTextContent("confirmed"));
  });
});
