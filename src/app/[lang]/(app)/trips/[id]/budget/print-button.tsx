"use client";

import { Printer } from "lucide-react";

import { useT } from "@/i18n/client";

export function PrintButton() {
  const { t } = useT();
  return (
    <button type="button" onClick={() => window.print()} className="btn btn-primary print:hidden">
      <Printer className="size-4" aria-hidden /> {t.trip.budget.report.printButton}
    </button>
  );
}
