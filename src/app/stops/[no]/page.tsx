import { Suspense } from "react";
import { StopDetail } from "./stop-detail";

export const metadata = { title: "CHS Driver – Invoice" };

// The invoice number comes from the URL on the phone (useParams), so this page stays a static
// shell and can open from the saved copy without signal.
export default function StopPage() {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-xl p-3"><div className="card h-80 animate-pulse" /></main>}>
      <StopDetail />
    </Suspense>
  );
}
